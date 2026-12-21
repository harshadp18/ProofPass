import { describe, expect, it } from 'vitest';
import {
  SEED_POLICIES,
  VCT,
  checkRequestedOptional,
  validatePolicy,
  type PolicyDefinition,
} from '../src/index';

describe('TC-19 / TC-27 policy validation', () => {
  it('nine seeded policies, all valid', () => {
    expect(SEED_POLICIES).toHaveLength(9);
    expect(new Set(SEED_POLICIES.map((p) => p.id)).size).toBe(9);
    for (const p of SEED_POLICIES)
      expect(validatePolicy(p), p.id).toEqual({ ok: true, errors: [] });
  });

  it('age policies ask for exactly one claim and forbid the rest of all three types', () => {
    const p = SEED_POLICIES.find((x) => x.id === 'age-over-18')!;
    expect(p.requiredClaims).toEqual(['ageOver18']);
    expect(p.optionalClaims).toEqual([]);
    expect(p.forbiddenClaims).toContain('ageOver21');
    expect(p.forbiddenClaims).toContain('currentEmployee');
    expect(p.forbiddenClaims).toContain('memberSince');
    expect(p.forbiddenClaims).not.toContain('ageOver18');
  });

  const base: PolicyDefinition = SEED_POLICIES.find((x) => x.id === 'student-discount')!;
  it('rejects empty required, overlap and unclassified claims', () => {
    expect(validatePolicy({ ...base, requiredClaims: [] }).ok).toBe(false);
    expect(validatePolicy({ ...base, optionalClaims: ['currentStudent'] }).ok).toBe(false);
    expect(
      validatePolicy({ ...base, forbiddenClaims: ['programme', 'academicYear', 'ageOver18'] }).ok,
    ).toBe(false);
  });

  it('TC-27: a required claim missing from one listed vct is rejected', () => {
    const multi: PolicyDefinition = {
      ...base,
      vcts: [VCT.STUDENT_ENROLMENT, VCT.DEGREE],
      requiredClaims: ['currentStudent'],
    };
    expect(validatePolicy(multi).ok).toBe(false);
  });

  it('rule 4: forbidden and unknown optional claims are reported', () => {
    expect(checkRequestedOptional(base, ['institutionName']).ok).toBe(true);
    const r = checkRequestedOptional(base, ['programme', 'nonsense']);
    expect(r).toEqual({
      ok: false,
      forbiddenRequested: ['programme'],
      unknownRequested: ['nonsense'],
    });
  });
});
