/** Fixed-window rate limits in Postgres (SPEC §4.5). */
import { createHmac } from "node:crypto";
import { and, eq, gt, sql } from "drizzle-orm";
import { db } from "@/db/client";
import { rateLimits } from "@/db/schema";
import { env } from "@/env";
import { ApiError } from "./http";

const MINUTE = 60;

export const LIMITS = {
  "login-ip": { limit: 20, windowSeconds: 15 * MINUTE },
  "login-account": { limit: 10, windowSeconds: 15 * MINUTE },
  "signup": { limit: 5, windowSeconds: 60 * MINUTE },
  "verify-domain": { limit: 10, windowSeconds: 10 * MINUTE },
  "request-get": { limit: 60, windowSeconds: MINUTE },
  "presentation": { limit: 10, windowSeconds: MINUTE },
  "presentation-per-request": { limit: 6, windowSeconds: 10 * MINUTE },
  "presentation-global": { limit: 600, windowSeconds: MINUTE },
  "wallet-inbox": { limit: 120, windowSeconds: MINUTE },
  "create-request": { limit: 30, windowSeconds: MINUTE },
  "api-key-fail": { limit: 20, windowSeconds: MINUTE },
  "demo-reset": { limit: 3, windowSeconds: 60 * MINUTE },
  "ext-create": { limit: 10, windowSeconds: MINUTE },
  "ext-result": { limit: 30, windowSeconds: MINUTE },
  "ext-global": { limit: 300, windowSeconds: MINUTE },
  "vault-params": { limit: 30, windowSeconds: MINUTE },
  "vault-signup": { limit: 30, windowSeconds: 60 * MINUTE },
  /** Failures for one name from one address. */
  "vault-login": { limit: 10, windowSeconds: 15 * MINUTE },
  /** Failures for one name from everywhere. */
  "vault-login-name": { limit: 100, windowSeconds: 60 * MINUTE },
  /** Failures from one address for all names. A college shares one address, so it is not lower. */
  "vault-login-ip": { limit: 50, windowSeconds: 15 * MINUTE },
} as const;
export type RateLimitRoute = keyof typeof LIMITS;

/** First entry of `x-forwarded-for` in production (set by Vercel's edge), 127.0.0.1 in development. */
export function clientIp(req: Request): string {
  if (env().NODE_ENV !== "production") return "127.0.0.1";
  return req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
}

/** IP addresses are stored only as a keyed hash (D-16). */
export const ipHash = (req: Request): string =>
  createHmac("sha256", Buffer.from(env().RATE_LIMIT_SECRET, "base64"))
    .update(clientIp(req))
    .digest("hex")
    .slice(0, 32);

/** Counts one hit and returns the new count of the current window. */
async function count(route: RateLimitRoute, subject: string): Promise<number> {
  const { windowSeconds } = LIMITS[route];
  const windowStart = sql`to_timestamp(floor(extract(epoch from now()) / ${windowSeconds}) * ${windowSeconds})`;
  const [row] = await db()
    .insert(rateLimits)
    .values({ key: `${route}:${subject}`, windowStart, count: 1 })
    .onConflictDoUpdate({
      target: [rateLimits.key, rateLimits.windowStart],
      set: { count: sql`${rateLimits.count} + 1` },
    })
    .returning({ count: rateLimits.count });
  return row!.count;
}

function limited(windowSeconds: number): ApiError {
  const now = Math.floor(Date.now() / 1000);
  return new ApiError("RATE_LIMITED", undefined, windowSeconds - (now % windowSeconds));
}

export async function rateLimit(route: RateLimitRoute, subject: string): Promise<void> {
  if ((await count(route, subject)) > LIMITS[route].limit) throw limited(LIMITS[route].windowSeconds);
}

/** Takes one hit back, for limits that count only failures. */
export async function forgive(route: RateLimitRoute, subject: string): Promise<void> {
  const { windowSeconds } = LIMITS[route];
  await db()
    .update(rateLimits)
    .set({ count: sql`greatest(${rateLimits.count} - 1, 0)` })
    .where(
      and(
        eq(rateLimits.key, `${route}:${subject}`),
        gt(rateLimits.windowStart, sql`now() - make_interval(secs => ${windowSeconds})`),
      ),
    );
}

export const rateLimitIp = (route: RateLimitRoute, req: Request) => rateLimit(route, ipHash(req));

const lockKey = (email: string) => `login-lock:${email}`;

/** Refuses while the account is locked. */
export async function assertAccountNotLocked(email: string): Promise<void> {
  const { windowSeconds } = LIMITS["login-account"];
  const [row] = await db()
    .select({ until: rateLimits.windowStart })
    .from(rateLimits)
    .where(
      and(
        eq(rateLimits.key, lockKey(email)),
        gt(rateLimits.windowStart, sql`now() - make_interval(secs => ${windowSeconds})`),
      ),
    )
    .limit(1);
  if (row) {
    const left = Math.ceil(row.until.getTime() / 1000 + windowSeconds - Date.now() / 1000);
    throw new ApiError("RATE_LIMITED", undefined, Math.max(1, left));
  }
}

/** The 10th failed login locks the account for 15 minutes. */
export async function recordFailedLogin(email: string): Promise<void> {
  if ((await count("login-account", email)) < LIMITS["login-account"].limit) return;
  await db()
    .insert(rateLimits)
    .values({ key: lockKey(email), windowStart: sql`now()`, count: 1 })
    .onConflictDoNothing();
}
