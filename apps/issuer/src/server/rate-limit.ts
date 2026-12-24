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
  "offer-nonce": { limit: 20, windowSeconds: MINUTE },
  "offer-redeem": { limit: 10, windowSeconds: MINUTE },
  "offer-per-offer": { limit: 20, windowSeconds: 10 * MINUTE },
  "doc-get": { limit: 60, windowSeconds: MINUTE },
  "doc-attempt": { limit: 10, windowSeconds: MINUTE },
  "inbox-link": { limit: 10, windowSeconds: MINUTE },
  "inbox-get": { limit: 120, windowSeconds: MINUTE },
  "demo-reset": { limit: 3, windowSeconds: 60 * MINUTE },
  "attest-nonce": { limit: 20, windowSeconds: MINUTE },
  "attest-doc": { limit: 10, windowSeconds: MINUTE },
  "attest-global": { limit: 120, windowSeconds: MINUTE },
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
