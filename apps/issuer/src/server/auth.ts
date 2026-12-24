/** Admin sessions (SPEC §8.1.1). The database holds only the hash of a session token. */
import { createHash, timingSafeEqual } from "node:crypto";
import { randomB64u43, secretHashHex } from "@proofpass/core";
import type { LoginRequest, OperatorSignupRequest } from "@proofpass/core/api/issuer";
import { and, eq, lt, sql } from "drizzle-orm";
import { db } from "@/db/client";
import { admins, sessions } from "@/db/schema";
import { env } from "@/env";
import { audit } from "./audit";
import { ApiError } from "./http";
import { hashPassword, passwordProblem, verifyPassword } from "./password";
import { assertAccountNotLocked, rateLimitIp, recordFailedLogin } from "./rate-limit";

export const SESSION_COOKIE = "pp_issuer_session";
const LIFETIME_SECONDS = 12 * 60 * 60;

export interface SessionAdmin {
  id: string;
  email: string;
}

const cookie = (value: string, maxAge: number) =>
  `${SESSION_COOKIE}=${value}; HttpOnly; ${env().SESSION_COOKIE_SECURE ? "Secure; " : ""}SameSite=Lax; Path=/; Max-Age=${maxAge}`;
export const clearSessionCookie = () => cookie("", 0);

type WithHeaders = Pick<Request, "headers">;

export function sessionToken(req: WithHeaders): string | null {
  for (const part of (req.headers.get("cookie") ?? "").split(";")) {
    const [name, value] = part.trim().split("=");
    if (name === SESSION_COOKIE && value) return value;
  }
  return null;
}

/** Returns the `Set-Cookie` value of a new session. */
export async function createSession(adminId: string): Promise<string> {
  const token = randomB64u43();
  await db()
    .insert(sessions)
    .values({
      adminId,
      tokenHash: await secretHashHex(token),
      expiresAt: new Date(Date.now() + LIFETIME_SECONDS * 1000),
    });
  return cookie(token, LIFETIME_SECONDS);
}

export async function login(req: Request, body: LoginRequest): Promise<string> {
  await rateLimitIp("login-ip", req);
  const email = body.email.toLowerCase();
  await assertAccountNotLocked(email);
  const [admin] = await db().select().from(admins).where(eq(admins.email, email));
  if (!(await verifyPassword(body.password, admin?.passwordHash)) || !admin) {
    await recordFailedLogin(email);
    throw new ApiError("INVALID_CREDENTIALS");
  }
  const setCookie = await createSession(admin.id);
  await audit({ actorId: admin.id, action: "LOGIN" });
  return setCookie;
}

const digest = (v: string) => createHash("sha256").update(v).digest();

/**
 * A new admin of this issuer. The access code is checked before anything else, so without it nobody
 * learns which accounts exist (DV-63).
 */
export async function signup(req: Request, body: OperatorSignupRequest): Promise<string> {
  await rateLimitIp("signup", req);
  const code = env().ISSUER_SIGNUP_SECRET;
  if (!code) throw new ApiError("FORBIDDEN", "Sign-up is closed on this portal.");
  if (!timingSafeEqual(digest(body.accessCode), digest(code)))
    throw new ApiError("FORBIDDEN", "The access code is not right.");
  const email = body.email.toLowerCase();
  const problem = passwordProblem(email, body.password);
  if (problem) throw new ApiError("VALIDATION_FAILED", `The password ${problem}.`);
  const [admin] = await db()
    .insert(admins)
    .values({ email, passwordHash: await hashPassword(body.password) })
    .onConflictDoNothing({ target: admins.email })
    .returning({ id: admins.id });
  if (!admin) throw new ApiError("ALREADY_EXISTS");
  const setCookie = await createSession(admin.id);
  await audit({ actorId: admin.id, action: "LOGIN", details: { signup: true } });
  return setCookie;
}

export async function logout(req: Request): Promise<void> {
  const token = sessionToken(req);
  if (token) await db().delete(sessions).where(eq(sessions.tokenHash, await secretHashHex(token)));
}

/** 401 for a missing, expired (12 h) or idle (30 min) session; such a row is deleted. */
export async function requireAdmin(req: WithHeaders): Promise<SessionAdmin> {
  const token = sessionToken(req);
  if (!token) throw new ApiError("UNAUTHENTICATED");
  const tokenHash = await secretHashHex(token);
  const [row] = await db()
    .select({
      sessionId: sessions.id,
      id: admins.id,
      email: admins.email,
      valid: sql<boolean>`${sessions.expiresAt} > now() AND ${sessions.lastSeenAt} > now() - interval '30 minutes'`,
    })
    .from(sessions)
    .innerJoin(admins, eq(admins.id, sessions.adminId))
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
  return { id: row.id, email: row.email };
}

/** Who is signed in, for a page that everybody may open. */
export const signedInEmail = (headers: Headers): Promise<string | null> =>
  requireAdmin({ headers }).then(
    (admin) => admin.email,
    (e: unknown) => {
      if (e instanceof ApiError) return null;
      throw e;
    },
  );
