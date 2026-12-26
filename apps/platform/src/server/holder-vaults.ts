/**
 * Encrypted wallets (DV-80, docs/WALLET_SYNC_PLAN.md). The server keeps a blob that it can't open and
 * a keyed hash of the username. Calls leave no audit row and no log line: they would record when a
 * person uses the wallet. Only the vault routes may use this file and read its cookie (D-09).
 */
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { randomB64u43, secretHashHex } from "@proofpass/core";
import type {
  VaultLoginRequest,
  VaultParamsResponse,
  VaultPutRequest,
  VaultRekeyRequest,
  VaultResponse,
  VaultSignupRequest,
} from "@proofpass/core/api/vault";
import { and, eq, lte, ne, sql } from "drizzle-orm";
import { db, type Database, type Tx } from "@/db/client";
import { holderSessions, holderVaultHistory as history, holderVaults as vaults } from "@/db/schema";
import { env } from "@/env";
import { ApiError, route, type RouteContext } from "./http";
import { forgive, ipHash, rateLimit, rateLimitIp } from "./rate-limit";

const COOKIE_PATH = "/api/v1/vault";
const SESSION_SECONDS = 60 * 60;
const HISTORY = 5;

/** A route that does not exist while sync is off. */
export const vaultRoute = (handler: (ctx: RouteContext<Record<string, never>>) => Promise<Response>) =>
  route({ origin: "own" }, async (ctx) => {
    if (!env().NEXT_PUBLIC_WALLET_SYNC_ENABLED) throw new ApiError("NOT_FOUND");
    return handler(ctx);
  });

/**
 * The narrow path keeps the cookie away from verification requests, which it would link to a person.
 * `__Host-` needs `Path=/`, so it can't be used.
 */
const cookieName = () => (env().SESSION_COOKIE_SECURE ? "__Secure-pp_vault" : "pp_vault");
const cookie = (value: string, maxAge: number) =>
  `${cookieName()}=${value}; HttpOnly; ${env().SESSION_COOKIE_SECURE ? "Secure; " : ""}SameSite=Strict; Path=${COOKIE_PATH}; Max-Age=${maxAge}`;
export const clearVaultCookie = () => cookie("", 0);

function sessionToken(req: Request): string | null {
  for (const part of (req.headers.get("cookie") ?? "").split(";")) {
    const [name, value] = part.trim().split("=");
    if (name === cookieName() && value) return value;
  }
  return null;
}

/** The names can't contain "|", so a hash of one kind is never one of the other. */
const keyed = (kind: "user" | "salt", username: string) =>
  createHmac("sha256", Buffer.from(env().VAULT_INDEX_SECRET!, "base64"))
    .update(`${kind}|${username}`)
    .digest();
const usernameHash = (username: string) => keyed("user", username).toString("hex");

const sameHash = (a: string, b: string) => timingSafeEqual(Buffer.from(a, "hex"), Buffer.from(b, "hex"));
/** Compared when the name is unknown. No auth key has this hash. */
const NO_HASH = "0".repeat(64);
const wrong = () => new ApiError("INVALID_CREDENTIALS", "Username or passphrase is wrong.");

/** Every try counts before the check, so parallel guesses can't slip through; a right one is forgiven. */
async function limitFailures<T>(req: Request, name: string, work: () => Promise<T>): Promise<T> {
  // One hash of both, so that no row connects an address with a name.
  const pair = createHash("sha256").update(`${name}|${ipHash(req)}`).digest("hex");
  await rateLimit("vault-login", pair);
  await rateLimit("vault-login-name", name);
  let failed = false;
  try {
    return await work();
  } catch (e) {
    failed = e instanceof ApiError && e.code === "INVALID_CREDENTIALS";
    throw e;
  } finally {
    if (!failed) await Promise.all([forgive("vault-login", pair), forgive("vault-login-name", name)]);
  }
}

async function newSession(vaultId: string, on: Database | Tx): Promise<string> {
  const token = randomB64u43();
  await on.insert(holderSessions).values({
    tokenHash: await secretHashHex(token),
    vaultId,
    expiresAt: new Date(Date.now() + SESSION_SECONDS * 1000),
  });
  return cookie(token, SESSION_SECONDS);
}

type Row = typeof vaults.$inferSelect;
const toResponse = (v: Row): VaultResponse => ({
  vaultId: v.vaultId,
  suite: v.suite,
  salt: v.salt,
  keyEpoch: v.keyEpoch,
  wrapped: { iv: v.wrappedIv, ct: v.wrappedKey },
  version: v.version,
  box: { iv: v.iv, ct: v.ciphertext },
});

/** An unknown name gets a salt that is always the same, so the answer does not show that it is unknown. */
export async function vaultParams(req: Request, username: string): Promise<VaultParamsResponse> {
  await rateLimitIp("vault-params", req);
  const invented = keyed("salt", username).subarray(0, 16).toString("base64url");
  const [row] = await db()
    .select({ suite: vaults.suite, salt: vaults.salt })
    .from(vaults)
    .where(eq(vaults.usernameHash, usernameHash(username)));
  return row ?? { suite: 1, salt: invented };
}

export const limitSignup = (req: Request) => rateLimitIp("vault-signup", req);

/** Returns the `Set-Cookie` value of the new session. */
export async function signupVault(body: VaultSignupRequest): Promise<string> {
  const authHash = await secretHashHex(body.authKey);
  return db().transaction(async (tx) => {
    // Without a target: a used name and a used id end here, and never as a database error.
    const [row] = await tx
      .insert(vaults)
      .values({
        vaultId: body.vaultId,
        usernameHash: usernameHash(body.username),
        suite: body.suite,
        salt: body.salt,
        authHash,
        keyEpoch: body.keyEpoch,
        wrappedIv: body.wrapped.iv,
        wrappedKey: body.wrapped.ct,
        iv: body.box.iv,
        ciphertext: body.box.ct,
      })
      .onConflictDoNothing()
      .returning({ vaultId: vaults.vaultId });
    if (!row) throw new ApiError("ALREADY_EXISTS", "This username is taken.");
    return newSession(row.vaultId, tx);
  });
}

export async function loginVault(
  req: Request,
  body: VaultLoginRequest,
): Promise<{ setCookie: string; vault: VaultResponse }> {
  const name = usernameHash(body.username);
  const authHash = await secretHashHex(body.authKey);
  return limitFailures(req, name, () =>
    db().transaction(async (tx) => {
      // The lock orders this with `rekeyVault`: no session for an old passphrase can stay behind.
      const [row] = await tx.select().from(vaults).where(eq(vaults.usernameHash, name)).for("share");
      if (!sameHash(authHash, row?.authHash ?? NO_HASH) || !row) throw wrong();
      return { setCookie: await newSession(row.vaultId, tx), vault: toResponse(row) };
    }),
  );
}

interface VaultSession {
  tokenHash: string;
  vaultId: string;
  usernameHash: string;
  version: number;
}

/** 401 for a missing or expired session. */
async function requireSession(req: Request): Promise<VaultSession> {
  const token = sessionToken(req);
  if (!token) throw new ApiError("UNAUTHENTICATED");
  const tokenHash = await secretHashHex(token);
  const [row] = await db()
    .select({
      vaultId: vaults.vaultId,
      usernameHash: vaults.usernameHash,
      version: vaults.version,
      valid: sql<boolean>`${holderSessions.expiresAt} > now()`,
    })
    .from(holderSessions)
    .innerJoin(vaults, eq(vaults.vaultId, holderSessions.vaultId))
    .where(eq(holderSessions.tokenHash, tokenHash));
  if (!row?.valid) throw new ApiError("UNAUTHENTICATED");
  return { tokenHash, vaultId: row.vaultId, usernameHash: row.usernameHash, version: row.version };
}

const etag = (version: number) => `"${version}"`;

export async function readVault(req: Request): Promise<Response> {
  const session = await requireSession(req);
  // A proxy that compresses the answer makes the tag weak.
  const known = /^(?:W\/)?"?(\d+)"?$/.exec(req.headers.get("if-none-match")?.trim() ?? "")?.[1];
  if (known === String(session.version))
    return new Response(null, { status: 304, headers: { ETag: etag(session.version) } });
  const [row] = await db().select().from(vaults).where(eq(vaults.vaultId, session.vaultId));
  if (!row) throw new ApiError("UNAUTHENTICATED");
  return Response.json(toResponse(row), { headers: { ETag: etag(row.version) } });
}

/** For the routes with a large body: the session is checked before the body is read. */
export const requireVaultSession = async (req: Request): Promise<string> =>
  (await requireSession(req)).vaultId;

export async function writeVault(vaultId: string, body: VaultPutRequest): Promise<number> {
  const { baseVersion, box } = body;
  const current = and(eq(vaults.vaultId, vaultId), eq(vaults.version, baseVersion));
  return db().transaction(async (tx) => {
    // The second of two writes waits here, then finds another version and copies nothing.
    const copied = await tx.execute(sql`
      INSERT INTO ${history} (vault_id, version, iv, ciphertext)
      SELECT ${vaults.vaultId}, ${vaults.version}, ${vaults.iv}, ${vaults.ciphertext}
      FROM ${vaults} WHERE ${current} FOR UPDATE
      RETURNING version`);
    if (copied.length === 0) throw new ApiError("VERSION_CONFLICT");
    const [row] = await tx
      .update(vaults)
      .set({ version: baseVersion + 1, iv: box.iv, ciphertext: box.ct, updatedAt: sql`now()` })
      .where(current)
      .returning({ version: vaults.version });
    if (!row) throw new ApiError("VERSION_CONFLICT");
    await tx
      .delete(history)
      .where(and(eq(history.vaultId, vaultId), lte(history.version, baseVersion - HISTORY)));
    return row.version;
  });
}

/** Locks the vault of the session and checks the passphrase again. */
async function confirmed(tx: Tx, vaultId: string, authKey: string): Promise<{ keyEpoch: number }> {
  const [row] = await tx
    .select({ authHash: vaults.authHash, keyEpoch: vaults.keyEpoch })
    .from(vaults)
    .where(eq(vaults.vaultId, vaultId))
    .for("update");
  if (!sameHash(await secretHashHex(authKey), row?.authHash ?? NO_HASH) || !row) throw wrong();
  return row;
}

/** A new passphrase: the same vault key, wrapped again. Every other device must log in again. */
export async function rekeyVault(req: Request, body: VaultRekeyRequest): Promise<void> {
  const session = await requireSession(req);
  const authHash = await secretHashHex(body.authKey);
  await limitFailures(req, session.usernameHash, () =>
    db().transaction(async (tx) => {
      const { keyEpoch } = await confirmed(tx, session.vaultId, body.currentAuthKey);
      if (body.keyEpoch !== keyEpoch + 1) throw new ApiError("VERSION_CONFLICT");
      await tx
        .update(vaults)
        .set({
          suite: body.suite,
          salt: body.salt,
          authHash,
          keyEpoch: body.keyEpoch,
          wrappedIv: body.wrapped.iv,
          wrappedKey: body.wrapped.ct,
          updatedAt: sql`now()`,
        })
        .where(eq(vaults.vaultId, session.vaultId));
      await tx
        .delete(holderSessions)
        .where(
          and(eq(holderSessions.vaultId, session.vaultId), ne(holderSessions.tokenHash, session.tokenHash)),
        );
    }),
  );
}

export async function logoutVault(req: Request): Promise<void> {
  const token = sessionToken(req);
  if (token)
    await db().delete(holderSessions).where(eq(holderSessions.tokenHash, await secretHashHex(token)));
}

/** History and sessions go with the vault. The username is free again. */
export async function deleteVault(req: Request, authKey: string): Promise<void> {
  const session = await requireSession(req);
  await limitFailures(req, session.usernameHash, () =>
    db().transaction(async (tx) => {
      await confirmed(tx, session.vaultId, authKey);
      await tx.delete(vaults).where(eq(vaults.vaultId, session.vaultId));
    }),
  );
}
