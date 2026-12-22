import { z } from 'zod';

/** SD-JWT VC `typ` header value (SPEC §5.3). */
export const SD_JWT_VC_TYP = 'dc+sd-jwt' as const;

export const VCT = {
  STUDENT_ENROLMENT: 'urn:proofpass:vct:student-enrolment:v1',
  SEMESTER_RESULT: 'urn:proofpass:vct:semester-result:v1',
  DEGREE: 'urn:proofpass:vct:degree:v1',
  EMPLOYMENT: 'urn:proofpass:vct:employment:v1',
  MEMBERSHIP: 'urn:proofpass:vct:membership:v1',
  AADHAAR_QR: 'urn:proofpass:verified-id:aadhaar-qr:1',
  MARKSHEET: 'urn:proofpass:academic:marksheet:1',
} as const;

export type VctId = (typeof VCT)[keyof typeof VCT];
export const VCT_IDS = Object.values(VCT) as [VctId, ...VctId[]];
export const VctIdSchema = z.enum(VCT_IDS);

export const ISSUER_KINDS = ['COLLEGE', 'EMPLOYER', 'COMMUNITY', 'BRIDGE'] as const;
export type IssuerKind = (typeof ISSUER_KINDS)[number];
export const IssuerKindSchema = z.enum(ISSUER_KINDS);

export const VCTS_BY_KIND = {
  COLLEGE: [VCT.STUDENT_ENROLMENT, VCT.SEMESTER_RESULT, VCT.DEGREE],
  EMPLOYER: [VCT.EMPLOYMENT],
  COMMUNITY: [VCT.MEMBERSHIP],
  BRIDGE: [VCT.AADHAAR_QR, VCT.MARKSHEET],
} as const satisfies Record<IssuerKind, readonly VctId[]>;

/** An issuer may only use the credential types of its kind (SPEC §5.6 step 11b, S-29). */
export function isVctAllowedForKind(kind: IssuerKind, vct: string): boolean {
  return (VCTS_BY_KIND[kind] as readonly string[]).includes(vct);
}

const YEAR_MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const ACADEMIC_YEAR = /^\d{4}-\d{2}$/;
const PERCENTAGE_OR_CGPA = /^(\d{1,3}(\.\d{1,2})?%|\d{1,2}(\.\d{1,2})? CGPA)$/;
const text = (max: number) => z.string().min(1).max(max);
const alwaysTrue = z.literal(true);

/** Claim schemas, keys in issuance order (SPEC §5.2, §5.4 step 3). */
export const CLAIM_SCHEMAS = {
  [VCT.STUDENT_ENROLMENT]: z
    .object({
      currentStudent: alwaysTrue,
      institutionName: text(120),
      programme: text(120),
      academicYear: z.string().regex(ACADEMIC_YEAR),
      ageOver18: z.boolean(),
      ageOver21: z.boolean(),
    })
    .strict(),
  [VCT.SEMESTER_RESULT]: z
    .object({
      result: z.enum(['PASS', 'FAIL']),
      sgpa: z
        .number()
        .min(0)
        .max(10)
        .refine((n) => Math.abs(n * 100 - Math.round(n * 100)) < 1e-9, 'two decimals'),
      semester: z.number().int().min(1).max(8),
      programme: text(120),
      academicYear: z.string().regex(ACADEMIC_YEAR),
    })
    .strict(),
  [VCT.DEGREE]: z
    .object({
      degreeAwarded: alwaysTrue,
      degreeName: text(120),
      institutionName: text(120),
      graduationYear: z.number().int().min(1950).max(2100),
    })
    .strict(),
  [VCT.EMPLOYMENT]: z
    .object({
      currentEmployee: alwaysTrue,
      employerName: text(120),
      role: text(80),
      department: text(80),
      employedSince: z.string().regex(YEAR_MONTH),
      ageOver18: z.boolean(),
      ageOver21: z.boolean(),
    })
    .strict(),
  [VCT.MEMBERSHIP]: z
    .object({
      activeMember: alwaysTrue,
      communityName: text(120),
      membershipTier: text(40),
      memberSince: z.string().regex(YEAR_MONTH),
      ageOver18: z.boolean(),
      ageOver21: z.boolean(),
    })
    .strict(),
  [VCT.AADHAAR_QR]: z
    .object({
      ageOver18: z.boolean(),
      ageOver21: z.boolean(),
      name: text(120),
      gender: z.enum(['M', 'F', 'T']),
      state: text(120),
    })
    .strict(),
  [VCT.MARKSHEET]: z
    .object({
      passedClass12: z.boolean(),
      graduationVerified: z.boolean(),
      studentName: text(120),
      institutionOrBoard: text(160),
      examTitle: text(160),
      passingYear: z.number().int().min(1950).max(2100),
      resultStatus: z.enum(['PASS', 'FAIL', 'OTHER']),
      percentageOrCgpa: z.string().regex(PERCENTAGE_OR_CGPA).optional(),
    })
    .strict(),
} as const;

export type ClaimsOf<V extends VctId> = z.infer<(typeof CLAIM_SCHEMAS)[V]>;

/** Disclosable claim names per vct, in issuance order. */
export const CLAIM_NAMES: Record<VctId, readonly string[]> = Object.fromEntries(
  VCT_IDS.map((v) => [v, Object.keys(CLAIM_SCHEMAS[v].shape)]),
) as unknown as Record<VctId, readonly string[]>;

/** Claims that may be absent at issuance; no disclosure is made for an absent one (§5.4 step 1). */
export function optionalClaims(vct: VctId): readonly string[] {
  const shape: Record<string, z.ZodType> = CLAIM_SCHEMAS[vct].shape;
  return CLAIM_NAMES[vct].filter((name) => shape[name]!.safeParse(undefined).success);
}

export const VCT_DISPLAY_NAMES: Record<VctId, string> = {
  [VCT.STUDENT_ENROLMENT]: 'Student enrolment',
  [VCT.SEMESTER_RESULT]: 'Semester result',
  [VCT.DEGREE]: 'Degree',
  [VCT.EMPLOYMENT]: 'Employment',
  [VCT.MEMBERSHIP]: 'Membership',
  [VCT.AADHAAR_QR]: 'Verified ID (Aadhaar QR)',
  [VCT.MARKSHEET]: 'Marksheet',
};

export const CLAIM_LABELS: Record<string, string> = {
  currentStudent: 'Current student',
  institutionName: 'Institution name',
  programme: 'Programme',
  academicYear: 'Academic year',
  result: 'Result',
  sgpa: 'SGPA',
  semester: 'Semester',
  degreeAwarded: 'Degree awarded',
  degreeName: 'Degree',
  graduationYear: 'Graduation year',
  currentEmployee: 'Current employee',
  employerName: 'Employer',
  role: 'Role',
  department: 'Department',
  employedSince: 'Employed since',
  activeMember: 'Active member',
  communityName: 'Community',
  membershipTier: 'Membership tier',
  memberSince: 'Member since',
  ageOver18: 'Over 18',
  ageOver21: 'Over 21',
  name: 'Name',
  gender: 'Gender',
  state: 'State',
  passedClass12: 'Passed class 12',
  graduationVerified: 'Graduated',
  studentName: 'Student name',
  institutionOrBoard: 'Board or institution',
  examTitle: 'Exam',
  passingYear: 'Passing year',
  resultStatus: 'Result',
  percentageOrCgpa: 'Percentage or CGPA',
};

/** Credential validity in days (SPEC §5.2). */
export const VALIDITY_DAYS: Record<VctId, number> = {
  [VCT.STUDENT_ENROLMENT]: 180,
  [VCT.SEMESTER_RESULT]: 365,
  [VCT.EMPLOYMENT]: 365,
  [VCT.MEMBERSHIP]: 365,
  [VCT.DEGREE]: 3650,
  [VCT.AADHAAR_QR]: 180,
  [VCT.MARKSHEET]: 365,
};

export const RESERVED_CLAIM_NAMES = [
  'pp_evidence',
  '_sd',
  '_sd_alg',
  '...',
  'iss',
  'iat',
  'nbf',
  'exp',
  'vct',
  'cnf',
  'status',
  'sub',
  'aud',
  'jti',
] as const;

export function isReservedClaimName(name: string): boolean {
  return (RESERVED_CLAIM_NAMES as readonly string[]).includes(name);
}

/** Validates a claim set for a vct (all non-optional claims present, constraints hold). */
export function validateClaims(vct: VctId, claims: unknown) {
  return CLAIM_SCHEMAS[vct].safeParse(claims);
}

export function isLeapYear(y: number): boolean {
  return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
}

/**
 * ageOverN = birthDate <= issuedOn - N calendar years (D-20). A person born on 29 February
 * turns N on 1 March in non-leap years. Both inputs are UTC `YYYY-MM-DD` dates.
 */
export function isAgeOver(birthDate: string, issuedOn: string, years: number): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(issuedOn);
  if (!m || !/^\d{4}-\d{2}-\d{2}$/.test(birthDate)) throw new Error('dates must be YYYY-MM-DD');
  const y = Number(m[1]) - years;
  const mo = m[2];
  let d = m[3];
  if (mo === '02' && d === '29' && !isLeapYear(y)) d = '28';
  return birthDate <= `${String(y).padStart(4, '0')}-${mo}-${d}`;
}

export function computeAgeFacts(
  birthDate: string,
  issuedOn: string,
): { ageOver18: boolean; ageOver21: boolean } {
  return {
    ageOver18: isAgeOver(birthDate, issuedOn, 18),
    ageOver21: isAgeOver(birthDate, issuedOn, 21),
  };
}
