import { CompactSign, type JWK } from 'jose';
import {
  VCT,
  generateP256,
  importEs256,
  issueSdJwtVc,
  rejected,
  thumbprint,
  utf8Encode,
  b64uEncodeString,
  type ClaimValue,
  type VerifyDeps,
  type VctId,
} from '../src/index';

export const ISS = 'https://college.example';
export const STATUS_URI = `${ISS}/status/0b6c0d1e-7d8e-4f1a-9a6b-2f3c4d5e6f70`;
export const AUD = 'https://platform.example';
export const NONCE = 'n'.repeat(43);
export const NOW = 1_766_400_000;

export const SAMPLE_CLAIMS: Record<VctId, Record<string, ClaimValue>> = {
  [VCT.STUDENT_ENROLMENT]: {
    currentStudent: true,
    institutionName: 'Demo College of Engineering',
    programme: 'B.Tech Computer Science',
    academicYear: '2025-26',
    ageOver18: true,
    ageOver21: false,
  },
  [VCT.SEMESTER_RESULT]: {
    result: 'PASS',
    sgpa: 8.42,
    semester: 3,
    programme: 'B.Tech Computer Science',
    academicYear: '2025-26',
  },
  [VCT.DEGREE]: {
    degreeAwarded: true,
    degreeName: 'B.Tech',
    institutionName: 'Demo College of Engineering',
    graduationYear: 2026,
  },
  [VCT.EMPLOYMENT]: {
    currentEmployee: true,
    employerName: 'Demo Corp Technologies',
    role: 'Engineer',
    department: 'Platform',
    employedSince: '2024-07',
    ageOver18: true,
    ageOver21: true,
  },
  [VCT.MEMBERSHIP]: {
    activeMember: true,
    communityName: 'Demo Builders Club',
    membershipTier: 'Core',
    memberSince: '2023-09',
    ageOver18: false,
    ageOver21: false,
  },
  [VCT.AADHAAR_QR]: {
    ageOver18: true,
    ageOver21: true,
    name: 'Demo Holder One',
    gender: 'F',
    state: 'Maharashtra',
  },
  [VCT.MARKSHEET]: {
    passedClass12: true,
    graduationVerified: false,
    studentName: 'Demo Holder One',
    institutionOrBoard: 'Demo State Board',
    examTitle: 'Higher Secondary Certificate',
    passingYear: 2019,
    resultStatus: 'PASS',
    percentageOrCgpa: '78.40%',
  },
  [VCT.DEGREE_CERTIFICATE]: {
    degreeAwarded: true,
    completionStatus: 'CONFERRED',
    studentName: 'Demo Holder One',
    institutionName: 'Demo State University',
    degreeName: 'Bachelor of Science',
    graduationYear: 2022,
    percentageOrCgpa: '8.25 CGPA',
  },
  [VCT.DRIVING_LICENCE]: {
    ageOver18: true,
    ageOver21: true,
    licenceValid: true,
    licenceStatus: 'ACTIVE',
    validUntil: '2041-08-14',
    name: 'Demo Holder One',
  },
  [VCT.DIGILOCKER_DOCUMENT]: {
    documentVerified: true,
    documentType: 'Income certificate',
    issuingAuthority: 'DigiLocker / Digital India Corporation',
  },
  [VCT.SIGNED_DOCUMENT]: {
    signedBy: 'Demo State Board',
    issuerRecognised: true,
    trustRoot: 'ProofPass Demo Root CA',
    signedOn: '2026-06-01',
    documentType: 'Marksheet',
    holderName: 'Demo Holder One',
    issuingAuthority: 'Demo State University',
    documentDate: '2026-05-30',
  },
};

export async function setup() {
  const issuer = await generateP256();
  const holder = await generateP256();
  const kid = await thumbprint(issuer.publicJwk);
  return { issuer, holder, kid };
}

export type Setup = Awaited<ReturnType<typeof setup>>;

export function issue(
  s: Setup,
  vct: VctId = VCT.STUDENT_ENROLMENT,
  now = NOW,
  claims = SAMPLE_CLAIMS[vct],
) {
  return issueSdJwtVc({
    issuer: ISS,
    vct,
    claims,
    holderPublicJwk: s.holder.publicJwk,
    statusIdx: 7,
    statusUri: STATUS_URI,
    issuerPrivateJwk: s.issuer.privateJwk,
    issuerKid: s.kid,
    now,
  });
}

export function deps(s: { issuer: { publicJwk: JWK }; kid: string }, status = 0): VerifyDeps {
  return {
    resolveIssuerKey: async (iss, kid) =>
      iss !== ISS
        ? rejected('ISSUER_NOT_REGISTERED')
        : kid !== s.kid
          ? rejected('UNKNOWN_SIGNING_KEY')
          : { ok: true, publicJwk: s.issuer.publicJwk },
    resolveStatus: async () => ({ ok: true, value: status }),
  };
}

export const request = (
  requiredClaims: string[],
  optionalClaims: string[] = [],
  vcts: string[] = [VCT.STUDENT_ENROLMENT],
) => ({
  audience: AUD,
  nonce: NONCE,
  vcts,
  requiredClaims,
  optionalClaims,
});

/** Signs any header/payload with ES256 (for forged-header tests). */
export async function signRaw(
  header: Record<string, unknown>,
  payload: Record<string, unknown>,
  jwk: JWK,
): Promise<string> {
  return new CompactSign(utf8Encode(JSON.stringify(payload)))
    .setProtectedHeader(header as { alg: string })
    .sign(await importEs256(jwk));
}

export const unsigned = (header: object, payload: object) =>
  `${b64uEncodeString(JSON.stringify(header))}.${b64uEncodeString(JSON.stringify(payload))}.`;

export function decodePart(jwt: string, i: 0 | 1): Record<string, unknown> {
  return JSON.parse(Buffer.from(jwt.split('.')[i]!, 'base64url').toString('utf8'));
}
