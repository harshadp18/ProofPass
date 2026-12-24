import { describe, expect, it } from 'vitest';
import {
  CLAIM_NAMES,
  ISSUER_KINDS,
  VCT,
  VCTS_BY_KIND,
  VCT_IDS,
  computeAgeFacts,
  isAgeOver,
  validateClaims,
  isReservedClaimName,
} from '../src/index';

describe('TC-26 claim validation and kinds', () => {
  it('VCTS_BY_KIND matches §9.23', () => {
    expect(VCTS_BY_KIND.COLLEGE).toEqual([VCT.STUDENT_ENROLMENT, VCT.SEMESTER_RESULT, VCT.DEGREE]);
    expect(VCTS_BY_KIND.EMPLOYER).toEqual([VCT.EMPLOYMENT]);
    expect(VCTS_BY_KIND.COMMUNITY).toEqual([VCT.MEMBERSHIP]);
    expect(VCTS_BY_KIND.BRIDGE).toEqual([
      VCT.AADHAAR_QR,
      VCT.MARKSHEET,
      VCT.DEGREE_CERTIFICATE,
      VCT.DRIVING_LICENCE,
      VCT.DIGILOCKER_DOCUMENT,
      VCT.SIGNED_DOCUMENT,
    ]);
    expect(ISSUER_KINDS).toHaveLength(4);
  });

  it('claim names and counts per vct (disclosures: 6, 5, 4, 7, 6 incl. none reserved)', () => {
    expect(CLAIM_NAMES[VCT.STUDENT_ENROLMENT]).toHaveLength(6);
    expect(CLAIM_NAMES[VCT.SEMESTER_RESULT]).toHaveLength(5);
    expect(CLAIM_NAMES[VCT.DEGREE]).toHaveLength(4);
    expect(CLAIM_NAMES[VCT.EMPLOYMENT]).toHaveLength(7);
    expect(CLAIM_NAMES[VCT.MEMBERSHIP]).toHaveLength(6);
    for (const v of VCT_IDS)
      for (const c of CLAIM_NAMES[v]) expect(isReservedClaimName(c)).toBe(false);
  });

  it('degree', () => {
    const ok = {
      degreeAwarded: true,
      degreeName: 'BTech',
      institutionName: 'Demo',
      graduationYear: 2026,
    };
    expect(validateClaims(VCT.DEGREE, ok).success).toBe(true);
    expect(validateClaims(VCT.DEGREE, { ...ok, degreeAwarded: false }).success).toBe(false);
    expect(validateClaims(VCT.DEGREE, { ...ok, graduationYear: 1949 }).success).toBe(false);
    expect(validateClaims(VCT.DEGREE, { ...ok, graduationYear: 2101 }).success).toBe(false);
  });

  it('employment', () => {
    const ok = {
      currentEmployee: true,
      employerName: 'Corp',
      role: 'Eng',
      department: 'R&D',
      employedSince: '2024-07',
      ageOver18: true,
      ageOver21: true,
    };
    expect(validateClaims(VCT.EMPLOYMENT, ok).success).toBe(true);
    expect(validateClaims(VCT.EMPLOYMENT, { ...ok, employedSince: '2024-13' }).success).toBe(false);
    expect(validateClaims(VCT.EMPLOYMENT, { ...ok, employedSince: '2024-7' }).success).toBe(false);
    expect(validateClaims(VCT.EMPLOYMENT, { ...ok, currentEmployee: false }).success).toBe(false);
    expect(validateClaims(VCT.EMPLOYMENT, { ...ok, role: 'x'.repeat(81) }).success).toBe(false);
  });

  it('membership', () => {
    const ok = {
      activeMember: true,
      communityName: 'Club',
      membershipTier: 'Core',
      memberSince: '2023-09',
      ageOver18: false,
      ageOver21: false,
    };
    expect(validateClaims(VCT.MEMBERSHIP, ok).success).toBe(true);
    expect(validateClaims(VCT.MEMBERSHIP, { ...ok, membershipTier: '' }).success).toBe(false);
    expect(validateClaims(VCT.MEMBERSHIP, { ...ok, extra: 1 }).success).toBe(false);
    const { ageOver18: _omit, ...missing } = ok;
    expect(validateClaims(VCT.MEMBERSHIP, missing).success).toBe(false);
  });

  it('signed document: signer and root always, everything about the page optional (DV-69)', () => {
    const ok = {
      signedBy: 'Example Trading Company',
      issuerRecognised: false,
      trustRoot: 'CCA India 2022',
    };
    const valid = (o: object) => validateClaims(VCT.SIGNED_DOCUMENT, o).success;
    expect(valid(ok)).toBe(true);
    expect(
      valid({ ...ok, signedOn: '2026-06-01', documentType: 'Marksheet', holderName: 'Demo' }),
    ).toBe(true);
    for (const wrong of [
      { signedBy: 'x'.repeat(161) },
      { signedBy: '' },
      { signedOn: '01/06/2026' },
      { passedClass12: true },
      { ageOver18: true },
    ])
      expect(valid({ ...ok, ...wrong })).toBe(false);
    for (const vct of VCT_IDS.filter((v) => v !== VCT.SIGNED_DOCUMENT))
      for (const claim of ['signedBy', 'issuerRecognised'])
        expect(CLAIM_NAMES[vct]).not.toContain(claim);
  });

  it('student enrolment and semester result', () => {
    const e = {
      currentStudent: true,
      institutionName: 'D',
      programme: 'CS',
      academicYear: '2025-26',
      ageOver18: true,
      ageOver21: false,
    };
    expect(validateClaims(VCT.STUDENT_ENROLMENT, e).success).toBe(true);
    expect(validateClaims(VCT.STUDENT_ENROLMENT, { ...e, academicYear: '2025/26' }).success).toBe(
      false,
    );
    const r = { result: 'PASS', sgpa: 8.75, semester: 3, programme: 'CS', academicYear: '2025-26' };
    expect(validateClaims(VCT.SEMESTER_RESULT, r).success).toBe(true);
    expect(validateClaims(VCT.SEMESTER_RESULT, { ...r, sgpa: 8.755 }).success).toBe(false);
    expect(validateClaims(VCT.SEMESTER_RESULT, { ...r, sgpa: 10.01 }).success).toBe(false);
    expect(validateClaims(VCT.SEMESTER_RESULT, { ...r, semester: 9 }).success).toBe(false);
    expect(validateClaims(VCT.SEMESTER_RESULT, { ...r, result: 'MAYBE' }).success).toBe(false);
  });
});

describe('age facts (D-20)', () => {
  it('exactly 18 today is over 18; one day short is not', () => {
    expect(isAgeOver('2008-12-21', '2026-12-21', 18)).toBe(true);
    expect(isAgeOver('2008-12-22', '2026-12-21', 18)).toBe(false);
  });
  it('29 February births turn N on 1 March in non-leap years', () => {
    expect(isAgeOver('2008-02-29', '2026-02-28', 18)).toBe(false);
    expect(isAgeOver('2008-02-29', '2026-03-01', 18)).toBe(true);
  });
  it('seed birth dates around 2026-12-22', () => {
    expect(computeAgeFacts('2003-12-01', '2026-12-22')).toEqual({
      ageOver18: true,
      ageOver21: true,
    });
    expect(computeAgeFacts('2008-04-22', '2026-12-22')).toEqual({
      ageOver18: true,
      ageOver21: false,
    });
    expect(computeAgeFacts('2010-01-01', '2026-12-22')).toEqual({
      ageOver18: false,
      ageOver21: false,
    });
  });
  it('rejects malformed dates', () => {
    expect(() => isAgeOver('2008/12/21', '2026-12-21', 18)).toThrow();
  });
});
