/** Verifier API keys (SPEC §8.2.4, F-25). The database holds only the hash of a key. */
import { randomB64u43, secretHashHex, timingSafeEqualStr } from "@proofpass/core";
import type { ApiKeysResponse, CreateApiKeyResponse } from "@proofpass/core/api/platform";
import { and, count, desc, eq, isNull, lt, or, sql } from "drizzle-orm";
import type { z } from "zod";
import { db } from "@/db/client";
import { verifierApiKeys as keys, verifiers } from "@/db/schema";
import { audit } from "./audit";
import { requireVerifier, sessionToken, type SessionUser, type SessionVerifier } from "./auth";
import { ApiError, bearerKey } from "./http";
import { rateLimitIp } from "./rate-limit";

const MAX_KEYS = 5;

export async function listApiKeys(verifierId: string): Promise<z.input<typeof ApiKeysResponse>> {
  const rows = await db()
    .select()
    .from(keys)
    .where(eq(keys.verifierId, verifierId))
    .orderBy(desc(keys.createdAt));
  return {
    items: rows.map((k) => ({
      id: k.id,
      label: k.label,
      prefix: k.prefix,
      createdAt: k.createdAt.toISOString(),
      lastUsedAt: k.lastUsedAt?.toISOString() ?? null,
      revokedAt: k.revokedAt?.toISOString() ?? null,
    })),
  };
}

type Owner = SessionUser & { verifier: SessionVerifier };

/** The only moment the key itself leaves the server. */
export async function createApiKey(
  { id: actorId, verifier }: Owner,
  label: string,
): Promise<z.input<typeof CreateApiKeyResponse>> {
  const key = `pp_sk_${randomB64u43()}`;
  const prefix = key.slice(0, 10);
  const keyHash = await secretHashHex(key);
  return db().transaction(async (tx) => {
    // The lock makes the limit hold for two calls at the same moment.
    await tx.select({ id: verifiers.id }).from(verifiers).where(eq(verifiers.id, verifier.id)).for("update");
    const [active] = await tx
      .select({ n: count() })
      .from(keys)
      .where(and(eq(keys.verifierId, verifier.id), isNull(keys.revokedAt)));
    if (active!.n >= MAX_KEYS) throw new ApiError("API_KEY_LIMIT");
    const [row] = await tx
      .insert(keys)
      .values({ verifierId: verifier.id, label, keyHash, prefix })
      .returning({ id: keys.id });
    await audit({ actorId, action: "API_KEY_CREATED", target: row!.id }, tx);
    return { id: row!.id, label, prefix, key };
  });
}

export async function revokeApiKey({ id: actorId, verifier }: Owner, id: string): Promise<void> {
  await db().transaction(async (tx) => {
    const own = and(eq(keys.id, id), eq(keys.verifierId, verifier.id));
    const [key] = await tx.select().from(keys).where(own).for("update");
    if (!key) throw new ApiError("NOT_FOUND");
    if (key.revokedAt) return;
    await tx.update(keys).set({ revokedAt: sql`now()` }).where(own);
    await audit({ actorId, action: "API_KEY_REVOKED", target: id }, tx);
  });
}

/** An active verifier, by API key or by session, never by both. */
export async function requireVerifierOrKey(req: Request): Promise<{ id: string; domain: string }> {
  const key = bearerKey(req);
  if (key === null) return (await requireVerifier(req, { active: true })).verifier;
  if (sessionToken(req)) throw new ApiError("VALIDATION_FAILED", "Send an API key or a session, not both.");

  const keyHash = await secretHashHex(key);
  const [row] = await db()
    .select({
      keyId: keys.id,
      keyHash: keys.keyHash,
      revokedAt: keys.revokedAt,
      id: verifiers.id,
      domain: verifiers.domain,
      state: verifiers.state,
    })
    .from(keys)
    .innerJoin(verifiers, eq(verifiers.id, keys.verifierId))
    .where(eq(keys.keyHash, keyHash));
  if (!row || !timingSafeEqualStr(row.keyHash, keyHash) || row.revokedAt) {
    await rateLimitIp("api-key-fail", req);
    throw new ApiError("UNAUTHENTICATED");
  }
  if (row.state !== "ACTIVE") throw new ApiError("VERIFIER_NOT_ACTIVE");
  const stale = or(isNull(keys.lastUsedAt), lt(keys.lastUsedAt, sql`now() - interval '1 minute'`));
  await db().update(keys).set({ lastUsedAt: sql`now()` }).where(and(eq(keys.id, row.keyId), stale));
  return { id: row.id, domain: row.domain };
}
