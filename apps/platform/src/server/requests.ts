/** Verification requests: create, read, cancel, decline, expire (SPEC §7.4, §8.2.4, §8.2.5). */
import { randomB64u43, randomId22, type VctId } from "@proofpass/core";
import type {
  CreateRequestBody,
  CreateRequestResponse,
  VerifierRequestResponse,
  WalletRequestResponse,
} from "@proofpass/core/api/platform";
import { checkRequestedOptional, validatePolicy } from "@proofpass/core";
import { and, eq, lt, or, sql } from "drizzle-orm";
import { db, type Tx } from "@/db/client";
import { verificationEvents, verificationRequests, verifiers } from "@/db/schema";
import { env } from "@/env";
import { withLabels } from "./checks";
import { ApiError } from "./http";
import { currentPolicy } from "./policies";

export type RequestRow = typeof verificationRequests.$inferSelect;
type EventRow = typeof verificationEvents.$inferInsert;

const LIFETIME_SECONDS = 300;
const r = verificationRequests;

/** `PENDING`, or `VERIFYING` with a lock that ran out (§7.3 read-path rules). */
export const isOpen = or(
  eq(r.state, "PENDING"),
  and(eq(r.state, "VERIFYING"), lt(r.verifyingUntil, sql`now()`)),
);

export const addEvent = (
  row: Pick<RequestRow, "id" | "verifierId">,
  event: Pick<EventRow, "kind" | "outcome" | "outcomeCode">,
  tx?: Tx,
) =>
  (tx ?? db())
    .insert(verificationEvents)
    .values({ requestId: row.id, verifierId: row.verifierId, ...event });

export async function createRequest(
  verifierId: string,
  body: CreateRequestBody,
): Promise<CreateRequestResponse> {
  // Redirect requests (F-28) arrive in Phase 5; until then no return address is allowed.
  if (body.returnUrl !== undefined) throw new ApiError("BAD_RETURN_URL");
  const policy = await currentPolicy(body.policyId);
  if (!validatePolicy(policy).ok) throw new Error("stored policy is not valid");
  const optionalClaims = [...new Set(body.optionalClaims)];
  const check = checkRequestedOptional(policy, optionalClaims);
  if (!check.ok) {
    const parts = [
      check.forbiddenRequested.length > 0 && `forbidden: ${check.forbiddenRequested.join(", ")}`,
      check.unknownRequested.length > 0 && `unknown: ${check.unknownRequested.join(", ")}`,
    ].filter(Boolean);
    throw new ApiError("POLICY_VIOLATION", `The policy does not allow these claims (${parts.join("; ")}).`);
  }
  const id = randomId22();
  const expiresAt = new Date(Date.now() + LIFETIME_SECONDS * 1000);
  await db().transaction(async (tx) => {
    await tx.insert(r).values({
      id,
      verifierId,
      policyId: policy.id,
      policyVersion: policy.version,
      policyHash: policy.policyHash,
      purpose: policy.purpose,
      vcts: policy.vcts,
      requiredClaims: policy.requiredClaims,
      optionalClaims,
      nonce: randomB64u43(),
      audience: `${env().PLATFORM_ORIGIN}/verifiers/${verifierId}`,
      state: "PENDING",
      expiresAt,
    });
    await addEvent({ id, verifierId }, { kind: "CREATED" }, tx);
  });
  return {
    requestId: id,
    walletUrl: `${env().PLATFORM_ORIGIN}/wallet/r/${id}`,
    expiresAt: expiresAt.toISOString(),
    vcts: policy.vcts,
    requiredClaims: policy.requiredClaims,
    optionalClaims,
    purpose: policy.purpose,
  };
}

/** Loads a request and applies the expiry rule. */
export async function loadRequest(id: string): Promise<RequestRow> {
  const find = async () => (await db().select().from(r).where(eq(r.id, id)))[0];
  const row = await find();
  if (!row) throw new ApiError("NOT_FOUND");
  const open = row.state === "PENDING" || row.state === "VERIFYING";
  if (!open || row.expiresAt.getTime() > Date.now()) return row;
  await db().transaction((tx) => expireRequests(tx, id));
  return (await find())!;
}

/** Expires one request on read, or all of them (housekeeping). A running check is left alone. */
export async function expireRequests(tx: Tx, id?: string): Promise<number> {
  const rows = await tx
    .update(r)
    .set({ state: "EXPIRED", nonce: null, verifyingUntil: null })
    .where(and(isOpen, sql`${r.expiresAt} <= now()`, id === undefined ? undefined : eq(r.id, id)))
    .returning({ id: r.id, verifierId: r.verifierId });
  for (const row of rows) await addEvent(row, { kind: "EXPIRED" }, tx);
  return rows.length;
}

/** The error a closed request answers with, or null while it is open. */
export function closedError(row: RequestRow): ApiError | null {
  if (row.state === "EXPIRED") return new ApiError("REQUEST_EXPIRED");
  if (row.state === "PENDING" || row.state === "VERIFYING") return null;
  return new ApiError("REQUEST_ALREADY_USED");
}

/** A lock that ran out counts as `PENDING`. */
const visibleState = (row: RequestRow): RequestRow["state"] =>
  row.state === "VERIFYING" && row.verifyingUntil && row.verifyingUntil.getTime() < Date.now()
    ? "PENDING"
    : row.state;

export async function getWalletRequest(id: string): Promise<WalletRequestResponse> {
  const row = await loadRequest(id);
  const closed = closedError(row);
  if (closed) throw closed;
  const [verifier] = await db().select().from(verifiers).where(eq(verifiers.id, row.verifierId));
  const opened = and(eq(verificationEvents.requestId, id), eq(verificationEvents.kind, "OPENED"));
  if ((await db().select({ id: verificationEvents.id }).from(verificationEvents).where(opened).limit(1)).length === 0)
    await addEvent(row, { kind: "OPENED" });
  return {
    requestId: row.id,
    state: visibleState(row) as "PENDING" | "VERIFYING",
    channel: row.channel,
    siteOrigin: row.channel === "EXTENSION" ? row.siteOrigin : null,
    verifier: {
      id: verifier!.id,
      name: verifier!.name,
      domain: verifier!.domain,
      domainVerified: verifier!.domainVerifiedAt !== null,
      state: verifier!.state,
    },
    purpose: row.purpose,
    policy: { id: row.policyId, version: row.policyVersion, policyHash: row.policyHash },
    vcts: row.vcts as VctId[],
    requiredClaims: row.requiredClaims,
    optionalClaims: row.optionalClaims,
    nonce: row.nonce!,
    audience: row.audience,
    responseUri: `${env().PLATFORM_ORIGIN}/api/v1/requests/${row.id}/presentation`,
    expiresAt: row.expiresAt.toISOString(),
  };
}

async function loadOwned(verifierId: string, id: string): Promise<RequestRow> {
  const row = await loadRequest(id);
  if (row.verifierId !== verifierId) throw new ApiError("FORBIDDEN");
  return row;
}

export async function getVerifierRequest(
  verifierId: string,
  id: string,
): Promise<VerifierRequestResponse> {
  const row = await loadOwned(verifierId, id);
  return {
    id: row.id,
    state: visibleState(row),
    outcome: row.outcome,
    outcomeCode: row.outcomeCode,
    lastErrorCode: row.lastErrorCode,
    attempts: row.attempts,
    disclosedClaims: row.disclosedClaims ?? {},
    issuerName: row.issuerName,
    assurance: row.assurance,
    evidence: row.evidence,
    // Receipts (§5.15) are built in Phase 5.
    receipt: null,
    checks: withLabels(row.checks),
    purpose: row.purpose,
    requiredClaims: row.requiredClaims,
    optionalClaims: row.optionalClaims,
    expiresAt: row.expiresAt.toISOString(),
    completedAt: row.completedAt?.toISOString() ?? null,
  };
}

export async function cancelRequest(verifierId: string, id: string): Promise<void> {
  const row = await loadOwned(verifierId, id);
  await db().transaction(async (tx) => {
    const done = await tx
      .update(r)
      .set({ state: "CANCELLED", nonce: null, verifyingUntil: null })
      .where(and(eq(r.id, id), isOpen))
      .returning({ id: r.id });
    if (done.length === 0) throw new ApiError("INVALID_TRANSITION");
    await addEvent(row, { kind: "CANCELLED" }, tx);
  });
}

export async function declineRequest(id: string): Promise<{ returnTo: string | null }> {
  const row = await loadRequest(id);
  const closed = closedError(row);
  if (closed) throw closed;
  const result = { outcome: "INCOMPLETE", outcomeCode: "HOLDER_DECLINED" } as const;
  await db().transaction(async (tx) => {
    const done = await tx
      .update(r)
      .set({ state: "DECLINED", ...result, nonce: null, verifyingUntil: null, completedAt: sql`now()` })
      .where(and(eq(r.id, id), isOpen))
      .returning({ id: r.id });
    if (done.length === 0) throw new ApiError("REQUEST_BUSY");
    await addEvent(row, { kind: "DECLINED", ...result }, tx);
  });
  return { returnTo: null };
}
