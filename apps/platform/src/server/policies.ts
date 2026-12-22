/** Verification policies (SPEC §9.8). Read-only: rows come from the seed. */
import { checkRequestedOptional, latestPolicy, VCT_DISPLAY_NAMES, type VctId } from "@proofpass/core";
import type { PolicyJson } from "@proofpass/core/api/platform";
import { and, asc, eq } from "drizzle-orm";
import { db } from "@/db/client";
import { policies } from "@/db/schema";
import { ApiError } from "./http";

type Row = typeof policies.$inferSelect;

const toJson = (p: Row): PolicyJson => ({
  id: p.id,
  version: p.version,
  purpose: p.purpose,
  description: p.description,
  vcts: p.vcts as VctId[],
  vctDisplayNames: p.vcts.map((v) => VCT_DISPLAY_NAMES[v as VctId]),
  requiredClaims: p.requiredClaims,
  optionalClaims: p.optionalClaims,
  forbiddenClaims: p.forbiddenClaims,
  policyHash: p.policyHash,
});

const activeRows = () =>
  db().select().from(policies).where(eq(policies.active, true)).orderBy(asc(policies.createdAt), asc(policies.id));

export async function listPolicies(): Promise<PolicyJson[]> {
  const rows = await activeRows();
  return [...new Set(rows.map((r) => r.id))].map((id) => toJson(latestPolicy(rows, id)!));
}

/** The version a new request uses: the highest active one. */
export async function currentPolicy(id: string): Promise<PolicyJson> {
  const row = latestPolicy(await activeRows(), id);
  if (!row) throw new ApiError("POLICY_NOT_FOUND");
  return toJson(row);
}

/** An exact version, also an inactive one, because stored requests point to it. */
export async function getPolicy(id: string, version: number): Promise<PolicyJson> {
  const [row] = await db()
    .select()
    .from(policies)
    .where(and(eq(policies.id, id), eq(policies.version, version)));
  if (!row) throw new ApiError("POLICY_NOT_FOUND");
  return toJson(row);
}

export async function validateRequested(policyId: string, requestedClaims: string[]) {
  const p = await currentPolicy(policyId);
  const extra = requestedClaims.filter((c) => !p.requiredClaims.includes(c));
  const check = checkRequestedOptional(p, extra);
  const missingRequired = p.requiredClaims.filter((c) => !requestedClaims.includes(c));
  return {
    ok: check.ok && missingRequired.length === 0,
    required: p.requiredClaims,
    allowedOptional: p.optionalClaims,
    forbiddenRequested: check.forbiddenRequested,
    unknownRequested: check.unknownRequested,
    missingRequired,
  };
}
