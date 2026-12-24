import { CLAIM_NAMES, VCT, VCT_DISPLAY_NAMES, type VctId } from '../vct';
import type { PolicyDefinition } from './types';

const AGE_TYPES: readonly VctId[] = [VCT.STUDENT_ENROLMENT, VCT.EMPLOYMENT, VCT.MEMBERSHIP];
const AGE_TYPES_V2: readonly VctId[] = [...AGE_TYPES, VCT.AADHAAR_QR];
const AGE_TYPES_V3: readonly VctId[] = [...AGE_TYPES_V2, VCT.DRIVING_LICENCE];
/** Every claim of the listed types except `keep`. */
const otherThan = (keep: string, types: readonly VctId[] = AGE_TYPES) =>
  [...new Set(types.flatMap((v) => CLAIM_NAMES[v]))].filter((c) => c !== keep);

/**
 * Twenty seeded policy rows (SPEC §9.8; six are DV-65, the last one is DV-77). The seed computes `policy_hash` (§5.11). The nine v1
 * rows of v4.2 are never edited: their hashes are in test vectors and stored requests.
 */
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
  {
    id: 'age-over-18',
    version: 2,
    purpose: 'Age check (18+)',
    description: 'Asks only whether the person is over 18.',
    vcts: AGE_TYPES_V2,
    requiredClaims: ['ageOver18'],
    optionalClaims: [],
    forbiddenClaims: otherThan('ageOver18', AGE_TYPES_V2),
  },
  {
    id: 'age-over-21',
    version: 2,
    purpose: 'Age check (21+)',
    description: 'Asks only whether the person is over 21.',
    vcts: AGE_TYPES_V2,
    requiredClaims: ['ageOver21'],
    optionalClaims: [],
    forbiddenClaims: otherThan('ageOver21', AGE_TYPES_V2),
  },
  {
    id: 'class12-pass',
    version: 1,
    purpose: 'Proof of passing class 12',
    description: 'Confirms the person passed class 12 without revealing marks.',
    vcts: [VCT.MARKSHEET],
    requiredClaims: ['passedClass12'],
    optionalClaims: ['institutionOrBoard', 'passingYear'],
    forbiddenClaims: [
      'graduationVerified',
      'studentName',
      'examTitle',
      'resultStatus',
      'percentageOrCgpa',
    ],
  },
  {
    id: 'graduation-check',
    version: 1,
    purpose: 'Proof of graduation',
    description: 'Confirms the person graduated without revealing marks.',
    vcts: [VCT.MARKSHEET],
    requiredClaims: ['graduationVerified'],
    optionalClaims: ['institutionOrBoard', 'examTitle', 'passingYear'],
    forbiddenClaims: ['passedClass12', 'studentName', 'resultStatus', 'percentageOrCgpa'],
  },
  {
    id: 'age-over-18',
    version: 3,
    purpose: 'Age check (18+)',
    description: 'Asks only whether the person is over 18.',
    vcts: AGE_TYPES_V3,
    requiredClaims: ['ageOver18'],
    optionalClaims: [],
    forbiddenClaims: otherThan('ageOver18', AGE_TYPES_V3),
  },
  {
    id: 'age-over-21',
    version: 3,
    purpose: 'Age check (21+)',
    description: 'Asks only whether the person is over 21.',
    vcts: AGE_TYPES_V3,
    requiredClaims: ['ageOver21'],
    optionalClaims: [],
    forbiddenClaims: otherThan('ageOver21', AGE_TYPES_V3),
  },
  {
    id: 'degree-check',
    version: 2,
    purpose: 'Degree verification',
    description: 'Confirms a degree was awarded.',
    vcts: [VCT.DEGREE, VCT.DEGREE_CERTIFICATE],
    requiredClaims: ['degreeAwarded'],
    optionalClaims: ['degreeName', 'institutionName', 'graduationYear'],
    forbiddenClaims: ['completionStatus', 'studentName', 'percentageOrCgpa'],
  },
  {
    id: 'degree-completion-check',
    version: 1,
    purpose: 'Proof of completing a degree',
    description:
      'Shows whether a degree was conferred or its final year was passed, without marks.',
    vcts: [VCT.DEGREE_CERTIFICATE],
    requiredClaims: ['completionStatus'],
    optionalClaims: ['degreeName', 'institutionName', 'graduationYear'],
    forbiddenClaims: ['degreeAwarded', 'studentName', 'percentageOrCgpa'],
  },
  {
    id: 'driving-licence-check',
    version: 1,
    purpose: 'Valid driving licence',
    description: 'Confirms the driving licence was valid when it was checked.',
    vcts: [VCT.DRIVING_LICENCE],
    requiredClaims: ['licenceValid'],
    optionalClaims: ['licenceStatus', 'validUntil'],
    forbiddenClaims: ['ageOver18', 'ageOver21', 'name'],
  },
  {
    id: 'digilocker-document-check',
    version: 1,
    purpose: 'Genuine DigiLocker document',
    description: 'Confirms the person holds a DigiLocker document of this type. Shows no content.',
    vcts: [VCT.DIGILOCKER_DOCUMENT],
    requiredClaims: ['documentVerified', 'documentType'],
    optionalClaims: ['issuingAuthority'],
    forbiddenClaims: [],
  },
  {
    id: 'signed-document-check',
    version: 1,
    purpose: 'Genuine signed document',
    description:
      'Shows who signed a document and what it is. Does not prove what the document says.',
    vcts: [VCT.SIGNED_DOCUMENT],
    requiredClaims: ['signedBy', 'issuerRecognised'],
    optionalClaims: ['documentType', 'signedOn', 'issuingAuthority', 'documentDate', 'trustRoot'],
    forbiddenClaims: ['holderName'],
  },
];

/** Highest version of a policy id; new requests always use it (§9.8). Pass active rows only. */
export function latestPolicy<P extends Pick<PolicyDefinition, 'id' | 'version'>>(
  policies: readonly P[],
  id: string,
): P | undefined {
  return policies
    .filter((p) => p.id === id)
    .reduce<P | undefined>((best, p) => (best && best.version > p.version ? best : p), undefined);
}

export const policyVctDisplayNames = (p: PolicyDefinition): string[] =>
  p.vcts.map((v) => VCT_DISPLAY_NAMES[v]);
