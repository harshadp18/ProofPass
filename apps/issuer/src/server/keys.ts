/** Issuer signing keys (SPEC §9.2). Private keys are encrypted at rest and never leave this module. */
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { generateP256, thumbprint, type JWK } from "@proofpass/core";
import type { KeysResponse } from "@proofpass/core/api/issuer";
import { desc, eq, inArray } from "drizzle-orm";
import { db } from "@/db/client";
import { signingKeys } from "@/db/schema";
import { env } from "@/env";
import { audit } from "./audit";
import { ApiError } from "./http";

type KeyState = (typeof signingKeys.$inferSelect)["state"];

const encryptionKey = () => Buffer.from(env().ISSUER_KEY_ENCRYPTION_KEY, "base64");

/** base64(iv(12) || ciphertext || tag(16)), AES-256-GCM, bound to the kid. */
function encryptJwk(jwk: JWK, kid: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv).setAAD(Buffer.from(kid));
  const body = Buffer.concat([cipher.update(JSON.stringify(jwk), "utf8"), cipher.final()]);
  return Buffer.concat([iv, body, cipher.getAuthTag()]).toString("base64");
}

function decryptJwk(stored: string, kid: string): JWK {
  const raw = Buffer.from(stored, "base64");
  const decipher = createDecipheriv("aes-256-gcm", encryptionKey(), raw.subarray(0, 12))
    .setAAD(Buffer.from(kid))
    .setAuthTag(raw.subarray(-16));
  const body = Buffer.concat([decipher.update(raw.subarray(12, -16)), decipher.final()]);
  return JSON.parse(body.toString("utf8")) as JWK;
}

export interface SigningKey {
  kid: string;
  publicJwk: JWK;
  /** For `issueSdJwt` and `buildStatusListToken` only. */
  privateJwk: JWK;
}

const decrypted = new Map<string, SigningKey>();

/** The current key; decrypted once per process. 409 `NO_CURRENT_KEY` when there is none. */
export async function getCurrentSigningKey(): Promise<SigningKey> {
  const [row] = await db().select().from(signingKeys).where(eq(signingKeys.isCurrent, true));
  if (!row || row.state !== "ACTIVE") throw new ApiError("NO_CURRENT_KEY");
  let key = decrypted.get(row.kid);
  if (!key) {
    key = {
      kid: row.kid,
      publicJwk: row.publicJwk,
      privateJwk: decryptJwk(row.privateJwkEncrypted, row.kid),
    };
    decrypted.set(row.kid, key);
  }
  return key;
}

export async function listPublicKeys(
  states: KeyState[],
): Promise<{ kid: string; publicJwk: JWK }[]> {
  return db()
    .select({ kid: signingKeys.kid, publicJwk: signingKeys.publicJwk })
    .from(signingKeys)
    .where(inArray(signingKeys.state, states))
    .orderBy(signingKeys.createdAt);
}

/** First key of an issuer. Returns null, and changes nothing, when a current key exists. */
export async function createInitialKey(): Promise<{ kid: string } | null> {
  const [existing] = await db()
    .select({ kid: signingKeys.kid })
    .from(signingKeys)
    .where(eq(signingKeys.isCurrent, true));
  if (existing) return null;
  const { privateJwk, publicJwk } = await generateP256();
  const kid = await thumbprint(publicJwk);
  await db().transaction(async (tx) => {
    await tx.insert(signingKeys).values({
      kid,
      publicJwk,
      privateJwkEncrypted: encryptJwk(privateJwk, kid),
      state: "ACTIVE",
      isCurrent: true,
    });
    await audit({ actorId: null, action: "KEY_GENERATED", target: kid }, tx);
  });
  return { kid };
}

export async function listKeys(): Promise<KeysResponse> {
  const rows = await db().select().from(signingKeys).orderBy(desc(signingKeys.createdAt));
  return {
    keys: rows.map((k) => ({
      kid: k.kid,
      state: k.state,
      isCurrent: k.isCurrent,
      createdAt: k.createdAt.toISOString(),
      retiredAt: k.retiredAt?.toISOString() ?? null,
      onchainAddTx: k.onchainAddTx,
      onchainRetireTx: k.onchainRetireTx,
    })),
  };
}
