/** Issued credentials: list, detail, revoke, suspend, reinstate (SPEC §8.1.2, §9.12). */
import type { VctId } from "@proofpass/core";
import type {
  CredentialDetailResponse,
  CredentialsResponse,
  CredentialState,
  CredentialStatusRequest,
  CredentialStatusResponse,
} from "@proofpass/core/api/issuer";
import { and, desc, eq, sql } from "drizzle-orm";
import { db } from "@/db/client";
import { credentials, members, offers } from "@/db/schema";
import { audit } from "./audit";
import { ApiError } from "./http";
import { expireOffers } from "./offers";
import { setCredentialStatus } from "./status-lists";

const PAGE = 50;
const iso = (d: Date | null) => d?.toISOString() ?? null;

export async function listCredentials(query: {
  state?: CredentialState;
  cursor?: string;
}): Promise<CredentialsResponse> {
  // JSON times have milliseconds, the column has microseconds.
  const createdMs = sql`date_trunc('milliseconds', ${credentials.createdAt})`;
  const rows = await db()
    .select({ c: credentials, memberRef: members.memberRef, displayName: members.displayName })
    .from(credentials)
    .innerJoin(members, eq(members.id, credentials.memberId))
    .where(
      and(
        query.state && eq(credentials.state, query.state),
        query.cursor ? sql`${createdMs} < ${query.cursor}::timestamptz` : undefined,
      ),
    )
    .orderBy(desc(credentials.createdAt))
    .limit(PAGE + 1);
  const items = rows.slice(0, PAGE);
  return {
    items: items.map(({ c, memberRef, displayName }) => ({
      id: c.id,
      member: { memberRef, displayName },
      vct: c.vct as VctId,
      state: c.state,
      channel: c.channel,
      issuedAt: iso(c.issuedAt),
      expiresAt: iso(c.expiresAt),
    })),
    nextCursor: rows.length > PAGE ? iso(items.at(-1)!.c.createdAt) : null,
  };
}

export async function getCredential(id: string): Promise<CredentialDetailResponse> {
  const find = async () => {
    const [row] = await db()
      .select({
        c: credentials,
        o: offers,
        memberRef: members.memberRef,
        displayName: members.displayName,
      })
      .from(credentials)
      .innerJoin(members, eq(members.id, credentials.memberId))
      .innerJoin(offers, eq(offers.credentialId, credentials.id))
      .where(eq(credentials.id, id));
    if (!row) throw new ApiError("NOT_FOUND");
    return row;
  };
  let row = await find();
  if (row.o.state === "OPEN" && row.o.expiresAt.getTime() <= Date.now()) {
    await db().transaction((tx) => expireOffers(tx, row.o.id));
    row = await find();
  }
  const { c, o, memberRef, displayName } = row;
  return {
    id: c.id,
    member: { memberRef, displayName },
    vct: c.vct as VctId,
    claims: c.claims,
    state: c.state,
    channel: c.channel,
    statusIdx: c.statusIdx,
    issuedAt: iso(c.issuedAt),
    expiresAt: iso(c.expiresAt),
    revokedAt: iso(c.revokedAt),
    revocationReason: c.revocationReason,
    anchorTx: c.anchorTx,
    offer: { id: o.id, state: o.state, expiresAt: o.expiresAt.toISOString(), docId: o.docId },
  };
}

export const TRANSITIONS = {
  REVOKE: { from: ["ISSUED", "SUSPENDED"], to: "REVOKED", action: "CREDENTIAL_REVOKED" },
  SUSPEND: { from: ["ISSUED"], to: "SUSPENDED", action: "CREDENTIAL_SUSPENDED" },
  REINSTATE: { from: ["SUSPENDED"], to: "ISSUED", action: "CREDENTIAL_REINSTATED" },
} as const;

/** Bit, version, token, credential and audit row change in one transaction (SPEC §9.12). */
export async function changeStatus(
  adminId: string,
  id: string,
  body: CredentialStatusRequest,
): Promise<CredentialStatusResponse> {
  const { from, to, action } = TRANSITIONS[body.action];
  return db().transaction(async (tx) => {
    const [row] = await tx.select().from(credentials).where(eq(credentials.id, id)).for("update");
    if (!row) throw new ApiError("NOT_FOUND");
    if (!(from as readonly string[]).includes(row.state)) throw new ApiError("INVALID_TRANSITION");
    const list = await setCredentialStatus(tx, row.statusListId, row.statusIdx, to);
    await tx
      .update(credentials)
      .set({
        state: to,
        ...(to === "REVOKED" ? { revokedAt: sql`now()`, revocationReason: body.reason } : {}),
        ...(list.anchorTx ? { anchorTx: list.anchorTx } : {}),
      })
      .where(eq(credentials.id, id));
    await audit(
      {
        actorId: adminId,
        action,
        target: id,
        details: {
          ...(to === "REVOKED" ? { reason: body.reason } : {}),
          ...(list.anchorTx ? { tx: list.anchorTx } : {}),
        },
      },
      tx,
    );
    return { state: to, statusListVersion: list.version, anchorTx: list.anchorTx };
  });
}
