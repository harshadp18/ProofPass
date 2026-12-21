import { CLAIM_NAMES } from '../vct';
import type { PolicyDefinition } from './types';

export interface PolicyValidation {
  ok: boolean;
  errors: string[];
}

/** Validation rules 1–3 of SPEC §9.8 (run on seed and on every request creation). */
export function validatePolicy(p: PolicyDefinition): PolicyValidation {
  const errors: string[] = [];
  const req = new Set(p.requiredClaims);
  const opt = new Set(p.optionalClaims);
  const forb = new Set(p.forbiddenClaims);

  if (p.vcts.length === 0) errors.push('vcts must be non-empty');
  if (p.requiredClaims.length === 0) errors.push('requiredClaims must be non-empty');
  if (
    req.size !== p.requiredClaims.length ||
    opt.size !== p.optionalClaims.length ||
    forb.size !== p.forbiddenClaims.length
  ) {
    errors.push('claim lists must not contain duplicates');
  }
  for (const c of req) {
    if (opt.has(c)) errors.push(`${c} is both required and optional`);
    if (forb.has(c)) errors.push(`${c} is both required and forbidden`);
  }
  for (const c of opt) if (forb.has(c)) errors.push(`${c} is both optional and forbidden`);

  for (const vct of p.vcts) {
    const claims = new Set(CLAIM_NAMES[vct]);
    for (const c of [...req, ...opt]) {
      if (!claims.has(c)) errors.push(`${c} is not a claim of ${vct}`);
    }
    for (const c of claims) {
      if (!req.has(c) && !opt.has(c) && !forb.has(c))
        errors.push(`${c} of ${vct} is not classified`);
    }
  }
  return { ok: errors.length === 0, errors };
}

/** Rule 4 (request creation): chosen optional claims must be a subset of the policy's optional claims. */
export function checkRequestedOptional(p: PolicyDefinition, requested: readonly string[]) {
  const opt = new Set(p.optionalClaims);
  const forb = new Set(p.forbiddenClaims);
  const forbiddenRequested = requested.filter((c) => forb.has(c));
  const unknownRequested = requested.filter((c) => !opt.has(c) && !forb.has(c));
  return {
    ok: forbiddenRequested.length === 0 && unknownRequested.length === 0,
    forbiddenRequested,
    unknownRequested,
  };
}
