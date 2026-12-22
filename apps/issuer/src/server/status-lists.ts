/** Token status lists (SPEC §5.7, §9.12). */
import { randomUUID } from "node:crypto";
import {
  emptyStatusList,
  issuerIdHash,
  listIdHash,
  setStatus,
  sha256Hex,
  STATUS_INVALID,
  STATUS_SUSPENDED,
  STATUS_VALID,
} from "@proofpass/core";
import { buildStatusListToken } from "@proofpass/core/status/token";
import { eq, lt, sql } from "drizzle-orm";
import { db, type Tx } from "@/db/client";
import { statusLists } from "@/db/schema";
import { env } from "@/env";
import { registryWriter } from "./chain";
import { getCurrentSigningKey } from "./keys";

export async function signStatusList(
  uri: string,
  bytes: Uint8Array,
): Promise<{ token: string; tokenExp: Date }> {
  const { kid, privateJwk } = await getCurrentSigningKey();
  const now = Math.floor(Date.now() / 1000);
  const { token, exp } = await buildStatusListToken({
    uri,
    bytes: new Uint8Array(bytes),
    issuerPrivateJwk: privateJwk,
    kid,
    now,
  });
  return { token, tokenExp: new Date(exp * 1000) };
}

/** Creates the one status list of this issuer, if there is none. */
export async function ensureStatusList(): Promise<void> {
  const existing = await db().select({ id: statusLists.id }).from(statusLists).limit(1);
  if (existing.length > 0) return;
  const id = randomUUID();
  const uri = `${env().ISSUER_ORIGIN}/status/${id}`;
  const bytes = emptyStatusList();
  await db()
    .insert(statusLists)
    .values({ id, uri, bytes, ...(await signStatusList(uri, bytes)) });
}

/** The stored token, re-signed (same bytes, same version) when it expires within one hour. */
export async function currentStatusToken(id: string): Promise<string | null> {
  const [list] = await db().select().from(statusLists).where(eq(statusLists.id, id));
  if (!list) return null;
  if (list.tokenExp.getTime() > Date.now() + 60 * 60 * 1000) return list.token;
  return resignList(id);
}

/** Locks the row, so a parallel status change is never overwritten with old bytes. */
async function resignList(id: string): Promise<string> {
  return db().transaction(async (tx) => {
    const [list] = await tx.select().from(statusLists).where(eq(statusLists.id, id)).for("update");
    const signed = await signStatusList(list!.uri, list!.bytes);
    await tx.update(statusLists).set(signed).where(eq(statusLists.id, id));
    return signed.token;
  });
}

/** Housekeeping: tokens that expire within 12 hours (SPEC §7.3). */
export async function resignExpiringLists(): Promise<number> {
  const rows = await db()
    .select({ id: statusLists.id })
    .from(statusLists)
    .where(lt(statusLists.tokenExp, sql`now() + interval '12 hours'`));
  for (const { id } of rows) await resignList(id);
  return rows.length;
}

export const STATUS_VALUE = {
  ISSUED: STATUS_VALID,
  REVOKED: STATUS_INVALID,
  SUSPENDED: STATUS_SUSPENDED,
} as const;

/**
 * Changes the bytes of a list, anchors them when F-22 is on (before the commit), signs the new
 * token and raises the version (SPEC §9.12 steps 2 to 4). The caller owns the transaction.
 */
export async function updateStatusList(
  tx: Tx,
  listId: string,
  change: (bytes: Uint8Array) => void,
): Promise<{ version: number; anchorTx: string | null }> {
  const [list] = await tx.select().from(statusLists).where(eq(statusLists.id, listId)).for("update");
  if (!list) throw new Error("status list is missing");
  const bytes = new Uint8Array(list.bytes);
  change(bytes);
  const version = list.version + 1;
  let anchorTx: string | null = null;
  if (env().STATUS_ANCHOR_REQUIRED) {
    const { txHash } = await registryWriter().setStatusAnchor(
      issuerIdHash(env().ISSUER_ORIGIN),
      listIdHash(list.uri),
      `0x${await sha256Hex(bytes)}`,
      BigInt(version),
    );
    anchorTx = txHash;
  }
  await tx
    .update(statusLists)
    .set({
      bytes,
      version,
      ...(await signStatusList(list.uri, bytes)),
      ...(anchorTx ? { anchorTx, anchoredVersion: version } : {}),
      updatedAt: sql`now()`,
    })
    .where(eq(statusLists.id, listId));
  return { version, anchorTx };
}

export const setCredentialStatus = (
  tx: Tx,
  listId: string,
  idx: number,
  state: keyof typeof STATUS_VALUE,
) => updateStatusList(tx, listId, (bytes) => setStatus(bytes, idx, STATUS_VALUE[state]));
