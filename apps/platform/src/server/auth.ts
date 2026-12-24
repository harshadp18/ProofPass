/** User sessions (SPEC §8.1.1, §8.2.1). The database holds only the hash of a session token. */
import { createHash, timingSafeEqual } from "node:crypto";
import { randomB64u43, secretHashHex } from "@proofpass/core";
import type { LoginRequest, OperatorSignupRequest } from "@proofpass/core/api/platform";
import { and, eq, lt, sql } from "drizzle-orm";
import type { z } from "zod";
import { db } from "@/db/client";
import { sessions, users, verifiers } from "@/db/schema";
import { env } from "@/env";
import { audit } from "./audit";
import { ApiError } from "./http";
import { hashPassword, passwordProblem, verifyPassword } from "./password";
import { assertAccountNotLocked, rateLimitIp, recordFailedLogin } from "./rate-limit";

export const SESSION_COOKIE = "pp_platform_session";
const LIFETIME_SECONDS = 12 * 60 * 60;

export type SessionVerifier = Pick<
  typeof verifiers.$inferSelect,
  "id" | "name" | "domain" | "domainToken" | "state"
>;
export interface SessionUser {
  id: string;
  email: string;
  role: "ADMIN" | "VERIFIER";
  verifier: SessionVerifier | null;
}

const cookie = (value: string, maxAge: number) =>
  `${SESSION_COOKIE}=${value}; HttpOnly; ${env().SESSION_COOKIE_SECURE ? "Secure; " : ""}SameSite=Lax; Path=/; Max-Age=${maxAge}`;
export const clearSessionCookie = () => cookie("", 0);

export function sessionToken(req: Request): string | null {
  for (const part of (req.headers.get("cookie") ?? "").split(";")) {
    const [name, value] = part.trim().split("=");
    if (name === SESSION_COOKIE && value) return value;
  }
  return null;
}

/** Returns the `Set-Cookie` value of a new session. */
export async function createSession(userId: string): Promise<string> {
  const token = randomB64u43();
  await db()
    .insert(sessions)
    .values({
      userId,
      tokenHash: await secretHashHex(token),
      expiresAt: new Date(Date.now() + LIFETIME_SECONDS * 1000),
    });
  return cookie(token, LIFETIME_SECONDS);
}

export async function login(req: Request, body: z.infer<typeof LoginRequest>): Promise<string> {
  await rateLimitIp("login-ip", req);
  const email = body.email.toLowerCase();
  await assertAccountNotLocked(email);
  const [user] = await db().select().from(users).where(eq(users.email, email));
  if (!(await verifyPassword(body.password, user?.passwordHash)) || !user) {
    await recordFailedLogin(email);
    throw new ApiError("INVALID_CREDENTIALS");
  }
  const setCookie = await createSession(user.id);
  await audit({ actorId: user.id, action: "LOGIN" });
  return setCookie;
}

/** Hash of a password for a new account, or an error that says what is wrong with it. */
export async function newPasswordHash(email: string, password: string): Promise<string> {
  const problem = passwordProblem(email, password);
  if (problem) throw new ApiError("VALIDATION_FAILED", `The password ${problem}.`);
  return hashPassword(password);
}

const digest = (v: string) => createHash("sha256").update(v).digest();

/**
 * A new platform admin. The access code is checked before anything else, so without it nobody
 * learns which accounts exist (DV-63).
 */
export async function signupAdmin(req: Request, body: OperatorSignupRequest): Promise<string> {
  await rateLimitIp("signup", req);
  const code = env().ADMIN_SIGNUP_SECRET;
  if (!code) throw new ApiError("FORBIDDEN", "Sign-up is closed on this portal.");
  if (!timingSafeEqual(digest(body.accessCode), digest(code)))
    throw new ApiError("FORBIDDEN", "The access code is not right.");
  const email = body.email.toLowerCase();
  const [user] = await db()
    .insert(users)
    .values({ email, role: "ADMIN", passwordHash: await newPasswordHash(email, body.password) })
    .onConflictDoNothing({ target: users.email })
    .returning({ id: users.id });
  if (!user) throw new ApiError("ALREADY_EXISTS");
  const setCookie = await createSession(user.id);
  await audit({ actorId: user.id, action: "LOGIN", details: { signup: true } });
  return setCookie;
}

export async function logout(req: Request): Promise<void> {
  const token = sessionToken(req);
  if (token) await db().delete(sessions).where(eq(sessions.tokenHash, await secretHashHex(token)));
}

/** 401 for a missing, expired (12 h) or idle (30 min) session; such a row is deleted. */
export async function requireUser(req: Request): Promise<SessionUser> {
  const token = sessionToken(req);
  if (!token) throw new ApiError("UNAUTHENTICATED");
  const tokenHash = await secretHashHex(token);
  const [row] = await db()
    .select({
      sessionId: sessions.id,
      id: users.id,
      email: users.email,
      role: users.role,
      verifier: {
        id: verifiers.id,
        name: verifiers.name,
        domain: verifiers.domain,
        domainToken: verifiers.domainToken,
        state: verifiers.state,
      },
      valid: sql<boolean>`${sessions.expiresAt} > now() AND ${sessions.lastSeenAt} > now() - interval '30 minutes'`,
    })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .leftJoin(verifiers, eq(verifiers.id, users.verifierId))
    .where(eq(sessions.tokenHash, tokenHash));
  if (!row) throw new ApiError("UNAUTHENTICATED");
  if (!row.valid) {
    await db().delete(sessions).where(eq(sessions.id, row.sessionId));
    throw new ApiError("UNAUTHENTICATED");
  }
  await db()
    .update(sessions)
    .set({ lastSeenAt: sql`now()` })
    .where(
      and(eq(sessions.id, row.sessionId), lt(sessions.lastSeenAt, sql`now() - interval '1 minute'`)),
    );
  return { id: row.id, email: row.email, role: row.role, verifier: row.verifier };
}

export async function requirePlatformAdmin(req: Request): Promise<SessionUser> {
  const user = await requireUser(req);
  if (user.role !== "ADMIN") throw new ApiError("FORBIDDEN");
  return user;
}

export async function requireVerifier(
  req: Request,
  opts: { active: boolean },
): Promise<SessionUser & { verifier: SessionVerifier }> {
  const user = await requireUser(req);
  if (user.role !== "VERIFIER" || !user.verifier) throw new ApiError("FORBIDDEN");
  if (opts.active && user.verifier.state !== "ACTIVE") throw new ApiError("VERIFIER_NOT_ACTIVE");
  return { ...user, verifier: user.verifier };
}
