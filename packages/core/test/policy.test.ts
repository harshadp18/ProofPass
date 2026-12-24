import { describe, expect, it } from 'vitest';
import {
  SEED_POLICIES,
  VCT,
  checkRequestedOptional,
  validatePolicy,
  type PolicyDefinition,
} from '../src/index';

describe('TC-19 / TC-27 policy validation', () => {
  it('nineteen seeded policy rows, all valid', () => {
    expect(SEED_POLICIES).toHaveLength(19);
    expect(new Set(SEED_POLICIES.map((p) => `${p.id}@${p.version}`)).size).toBe(19);
    expect(new Set(SEED_POLICIES.map((p) => p.id)).size).toBe(14);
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

describe('TC-20 / TC-27 policy canonical hash', () => {
  it('canonicalJson sorts keys at every level and keeps array order', async () => {
    const { canonicalJson } = await import('../src/index');
    expect(canonicalJson({ b: 1, a: { d: [3, 1], c: 'x' } })).toBe(
      '{"a":{"c":"x","d":[3,1]},"b":1}',
    );
  });
  it('hash is stable across key order and vcts order', async () => {
    const { policyHash } = await import('../src/index');
    const p = SEED_POLICIES.find((x) => x.id === 'age-over-18')!;
    const reordered: PolicyDefinition = {
      forbiddenClaims: p.forbiddenClaims,
      optionalClaims: p.optionalClaims,
      requiredClaims: p.requiredClaims,
      vcts: [...p.vcts].reverse(),
      purpose: p.purpose,
      description: 'different description is not hashed',
      version: p.version,
      id: p.id,
    };
    const h = await policyHash(p);
    expect(h).toMatch(/^[0-9a-f]{64}$/);
    expect(await policyHash(reordered)).toBe(h);
    expect(await policyHash({ ...p, version: 2 })).not.toBe(h);
  });
});
