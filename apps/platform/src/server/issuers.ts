/** Issuer registration and state (SPEC §8.2.2, §8.2.3, §9.1). */
import { issuerIdHash, kidToBytes32 } from "@proofpass/core";
import type { IssuerResolveResponse, RegisterIssuerRequest } from "@proofpass/core/api/platform";
import { asc, eq, sql } from "drizzle-orm";
import { db } from "@/db/client";
import { issuers } from "@/db/schema";
import { env } from "@/env";
import { audit } from "./audit";
import { registryReader, registryWriter } from "./chain";
import { ApiError } from "./http";
import { fetchIssuerMetadata, MetadataError, metadataUriFor, usableKey } from "./issuer-metadata";
import { SafeFetchError } from "./safe-fetch";

/** https only, exactly an origin; http on localhost in development. */
function assertIssuerOrigin(origin: string): void {
  const url = new URL(origin);
  const local =
    env().NODE_ENV !== "production" &&
    env().ALLOW_INSECURE_LOCALHOST &&
    url.protocol === "http:" &&
    (url.hostname === "localhost" || url.hostname === "127.0.0.1");
  if (url.origin !== origin || (url.protocol !== "https:" && !local))
    throw new ApiError("VALIDATION_FAILED", "Enter only the origin, for example https://college.example");
}

export async function previewIssuer(origin: string) {
  assertIssuerOrigin(origin);
  const metadataUri = metadataUriFor(origin);
  try {
    const metadata = await fetchIssuerMetadata(origin, metadataUri);
    const keys = await Promise.all(metadata.keys.map(usableKey));
    if (metadata.issuer !== origin || keys.length === 0 || keys.some((k) => k === null))
      throw new ApiError("BAD_METADATA");
    return {
      origin,
      metadataUri,
      // The metadata of §5.8 has no name; the admin types it.
      issuerName: null,
      keys: keys.map((k) => ({ kid: k!.kid, thumbprintBytes32: kidToBytes32(k!.kid) })),
    };
  } catch (e) {
    if (e instanceof SafeFetchError) throw new ApiError("ISSUER_METADATA_UNAVAILABLE");
    if (e instanceof MetadataError) throw new ApiError("BAD_METADATA");
    throw e;
  }
}

/** The row becomes ACTIVE only after the transaction is confirmed; a chain failure leaves no row. */
export async function registerIssuer(actorId: string | null, input: RegisterIssuerRequest) {
  const { metadataUri, keys } = await previewIssuer(input.origin);
  if (!keys.some((k) => k.kid === input.initialKid))
    throw new ApiError("BAD_METADATA", "The selected key is not in the issuer's metadata.");
  const id = issuerIdHash(input.origin);
  const [row] = await db()
    .insert(issuers)
    .values({ ...input, metadataUri, issuerIdHash: id, state: "PENDING" })
    .onConflictDoNothing()
    .returning({ id: issuers.id });
  if (!row) throw new ApiError("ALREADY_EXISTS");

  let registerTx: string;
  try {
    const result = await registryWriter().registerIssuer(
      id,
      input.controllerAddress as `0x${string}`,
      metadataUri,
      kidToBytes32(input.initialKid),
    );
    registerTx = result.txHash;
  } catch (e) {
    await db().delete(issuers).where(eq(issuers.id, row.id));
    throw e;
  }
  registryReader().clearCache();
  await db()
    .update(issuers)
    .set({ state: "ACTIVE", registerTx, updatedAt: sql`now()` })
    .where(eq(issuers.id, row.id));
  await audit({
    actorId,
    action: "ISSUER_REGISTERED",
    target: row.id,
    details: { origin: input.origin, kind: input.kind, tx: registerTx },
  });
  return { id: row.id, state: "ACTIVE" as const, registerTx };
}

export async function setIssuerState(actorId: string, id: string, active: boolean) {
  const [row] = await db().select().from(issuers).where(eq(issuers.id, id));
  if (!row) throw new ApiError("NOT_FOUND");
  const state = active ? ("ACTIVE" as const) : ("SUSPENDED" as const);
  if (row.state === "PENDING" || row.state === state) throw new ApiError("INVALID_TRANSITION");
  const { txHash } = await registryWriter().setIssuerActive(row.issuerIdHash as `0x${string}`, active);
  registryReader().clearCache();
  await db()
    .update(issuers)
    .set({ state, updatedAt: sql`now()` })
    .where(eq(issuers.id, id));
  await audit({
    actorId,
    action: active ? "ISSUER_REACTIVATED" : "ISSUER_SUSPENDED",
    target: id,
    details: { tx: txHash },
  });
  return { state, tx: txHash };
}

export async function listIssuers() {
  const rows = await db().select().from(issuers).orderBy(asc(issuers.createdAt));
  return {
    items: rows.map((i) => ({
      id: i.id,
      name: i.name,
      origin: i.origin,
      kind: i.kind,
      state: i.state,
      controllerAddress: i.controllerAddress,
      initialKid: i.initialKid,
      registerTx: i.registerTx,
    })),
  };
}

export async function resolveIssuer(origin: string): Promise<IssuerResolveResponse> {
  const [row] = await db().select().from(issuers).where(eq(issuers.origin, origin));
  if (!row || row.state === "PENDING") throw new ApiError("NOT_FOUND");
  return { origin: row.origin, name: row.name, kind: row.kind, state: row.state };
}
