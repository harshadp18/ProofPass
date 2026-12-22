/** Token status lists (SPEC §5.7, §9.12). */
import { randomUUID } from "node:crypto";
import { emptyStatusList } from "@proofpass/core";
import { buildStatusListToken } from "@proofpass/core/status/token";
import { db } from "@/db/client";
import { statusLists } from "@/db/schema";
import { env } from "@/env";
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
