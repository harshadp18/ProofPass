import { CLAIM_NAMES, VCT, VCT_DISPLAY_NAMES, type VctId } from '../vct';
import type { PolicyDefinition } from './types';

const AGE_TYPES: readonly VctId[] = [VCT.STUDENT_ENROLMENT, VCT.EMPLOYMENT, VCT.MEMBERSHIP];
const allAgeTypeClaims = [...new Set(AGE_TYPES.flatMap((v) => CLAIM_NAMES[v]))];
const otherThan = (keep: string) => allAgeTypeClaims.filter((c) => c !== keep);

/** Nine seeded policies, version 1 (SPEC §9.8). The seed computes `policy_hash` (§5.11). */
export const SEED_POLICIES: readonly PolicyDefinition[] = [
  {
    id: 'student-discount',
    version: 1,
    purpose: 'Student discount eligibility',
    description: 'Confirms the person is a current student.',
    vcts: [VCT.STUDENT_ENROLMENT],
    requiredClaims: ['currentStudent'],
    optionalClaims: ['institutionName'],
    forbiddenClaims: ['programme', 'academicYear', 'ageOver18', 'ageOver21'],
  },
  {
    id: 'internship-eligibility',
    version: 1,
    purpose: 'Internship eligibility',
    description: 'Confirms current student status and optionally the programme.',
    vcts: [VCT.STUDENT_ENROLMENT],
    requiredClaims: ['currentStudent'],
    optionalClaims: ['institutionName', 'programme'],
    forbiddenClaims: ['academicYear', 'ageOver18', 'ageOver21'],
  },
  {
    id: 'college-event',
    version: 1,
    purpose: 'College event entry',
    description: 'Confirms the person is a current student for event entry.',
    vcts: [VCT.STUDENT_ENROLMENT],
    requiredClaims: ['currentStudent'],
    optionalClaims: ['academicYear'],
    forbiddenClaims: ['institutionName', 'programme', 'ageOver18', 'ageOver21'],
  },
  {
    id: 'exam-pass-check',
    version: 1,
    purpose: 'Proof of passing a semester',
    description: 'Confirms a semester result of PASS without revealing the grade.',
    vcts: [VCT.SEMESTER_RESULT],
    requiredClaims: ['result'],
    optionalClaims: ['semester', 'programme'],
    forbiddenClaims: ['sgpa', 'academicYear'],
  },
  {
    id: 'age-over-18',
    version: 1,
    purpose: 'Age check (18+)',
    description: 'Asks only whether the person is over 18.',
    vcts: AGE_TYPES,
    requiredClaims: ['ageOver18'],
    optionalClaims: [],
    forbiddenClaims: otherThan('ageOver18'),
  },
  {
    id: 'age-over-21',
    version: 1,
    purpose: 'Age check (21+)',
    description: 'Asks only whether the person is over 21.',
    vcts: AGE_TYPES,
    requiredClaims: ['ageOver21'],
    optionalClaims: [],
    forbiddenClaims: otherThan('ageOver21'),
  },
  {
    id: 'degree-check',
    version: 1,
    purpose: 'Degree verification',
    description: 'Confirms a degree was awarded.',
    vcts: [VCT.DEGREE],
    requiredClaims: ['degreeAwarded'],
    optionalClaims: ['degreeName', 'institutionName', 'graduationYear'],
    forbiddenClaims: [],
  },
  {
    id: 'employment-check',
    version: 1,
    purpose: 'Employment verification',
    description: 'Confirms current employment.',
    vcts: [VCT.EMPLOYMENT],
    requiredClaims: ['currentEmployee'],
    optionalClaims: ['employerName', 'role'],
    forbiddenClaims: ['department', 'employedSince', 'ageOver18', 'ageOver21'],
  },
  {
    id: 'member-access',
    version: 1,
    purpose: 'Members-only access',
    description: 'Confirms active membership.',
    vcts: [VCT.MEMBERSHIP],
    requiredClaims: ['activeMember'],
    optionalClaims: ['communityName', 'membershipTier'],
    forbiddenClaims: ['memberSince', 'ageOver18', 'ageOver21'],
  },
];

export const policyVctDisplayNames = (p: PolicyDefinition): string[] =>
  p.vcts.map((v) => VCT_DISPLAY_NAMES[v]);
