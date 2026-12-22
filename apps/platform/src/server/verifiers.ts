/** Verifier administration (SPEC §8.2.3, §9.1). */
import type { VerifierState } from "@proofpass/core/api/platform";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db/client";
import { verificationEvents, verificationRequests, verifiers } from "@/db/schema";
import { audit } from "./audit";
import { ApiError } from "./http";

export async function listVerifiers(state?: VerifierState) {
  const rows = await db()
    .select()
    .from(verifiers)
    .where(state && eq(verifiers.state, state))
    .orderBy(sql`(${verifiers.state} = 'PENDING_APPROVAL') DESC`, desc(verifiers.createdAt));
  return {
    items: rows.map((v) => ({
      id: v.id,
      name: v.name,
      domain: v.domain,
      state: v.state,
      domainMethod: v.domainMethod,
      domainVerifiedAt: v.domainVerifiedAt?.toISOString() ?? null,
      createdAt: v.createdAt.toISOString(),
    })),
  };
}

const stateIs = (id: string, states: VerifierState[]) =>
  and(eq(verifiers.id, id), inArray(verifiers.state, states));

async function refuse(id: string): Promise<never> {
  const [row] = await db().select({ id: verifiers.id }).from(verifiers).where(eq(verifiers.id, id));
  throw new ApiError(row ? "INVALID_TRANSITION" : "NOT_FOUND");
}

/** `PENDING_APPROVAL → ACTIVE`, and `SUSPENDED → ACTIVE` (approve again, §7.4). */
export async function approveVerifier(actorId: string, id: string) {
  const done = await db().transaction(async (tx) => {
    const [row] = await tx
      .update(verifiers)
      .set({ state: "ACTIVE", updatedAt: sql`now()` })
      .where(stateIs(id, ["PENDING_APPROVAL", "SUSPENDED"]))
      .returning({ id: verifiers.id });
    if (row) await audit({ actorId, action: "VERIFIER_APPROVED", target: id }, tx);
    return row;
  });
  if (!done) await refuse(id);
  return { state: "ACTIVE" as const };
}

/** Suspension also cancels every open request of the verifier. */
export async function suspendVerifier(actorId: string, id: string) {
  const done = await db().transaction(async (tx) => {
    const [row] = await tx
      .update(verifiers)
      .set({ state: "SUSPENDED", updatedAt: sql`now()` })
      .where(stateIs(id, ["ACTIVE"]))
      .returning({ id: verifiers.id });
    if (!row) return undefined;
    const cancelled = await tx
      .update(verificationRequests)
      .set({ state: "CANCELLED", nonce: null, walletAccountId: null })
      .where(and(eq(verificationRequests.verifierId, id), eq(verificationRequests.state, "PENDING")))
      .returning({ requestId: verificationRequests.id });
    if (cancelled.length > 0)
      await tx
        .insert(verificationEvents)
        .values(cancelled.map((c) => ({ ...c, verifierId: id, kind: "CANCELLED" as const })));
    await audit({ actorId, action: "VERIFIER_SUSPENDED", target: id }, tx);
    return row;
  });
  if (!done) await refuse(id);
  return { state: "SUSPENDED" as const };
}
