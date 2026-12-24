/**
 * Generates packages/core/test/vectors/vectors.json (SPEC §5.12).
 * Run: pnpm exec tsx scripts/gen-vectors.ts
 * Append mode: credentials and vectors already in the file are kept byte for byte; only missing
 * ones are added.
 * The keys below are TEST-ONLY fixtures, never used outside the vector file.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CompactSign, type JWK } from 'jose';
import {
  SEED_POLICIES,
  VCT,
  VCTS_BY_KIND,
  b64uEncodeString,
  createDisclosure,
  createPresentation,
  importEs256,
  issueSdJwtVc,
  publicJwkFrom,
  sha256B64uAscii,
  thumbprint,
  utf8Encode,
  type IssuerKind,
  type VctId,
} from '../packages/core/src/index';

const KEYS: Record<'issuer' | 'holder' | 'other', JWK> = {
  issuer: {
    kty: 'EC',
    crv: 'P-256',
    x: 'KcGSQsjpSv0xDxOSoc4Pv_g8JzbEnzEE6ZNj_04IkEc',
    y: 'GxgTFWTNVnc8cSYFXMrlhuMGZZkNeE5pF1BAJmJrojo',
    d: 'OraWxigD7bSRNj_lK3C9hiGIxzkQA97hlmPNOSKnXrY',
  },
  holder: {
    kty: 'EC',
    crv: 'P-256',
    x: 'LyuS7bIpF-jjI5pDttqA7GWyrze8B3oQl3vuTia1B14',
    y: 'c-unYHwW69S2-4M6bTvQjAplureuJjkfgzAY9_fjpGk',
    d: 'HpzXyDUwojfV2fY94dsiy55i25rbai_Ui-HyOo2eDlw',
  },
  other: {
    kty: 'EC',
    crv: 'P-256',
    x: '_KjaXWHEVj1iGlAULpXEXns1HxW9m7n1CzRlQjz8bFI',
    y: 'GkKTzeb_-Xai94Ys9iJDbAfl2JATRK_pqLnDeErMmiY',
    d: 'OrZ5C8CyUiDjm8vGEzuEsdttQTFfWayNR31atA4-RJc',
  },
};

const ISS = 'https://college.example';
const STATUS_URI = `${ISS}/status/0b6c0d1e-7d8e-4f1a-9a6b-2f3c4d5e6f70`;
const AUD = 'https://platform.example';
const NONCE = 'vectors-nonce-'.padEnd(43, 'x');
const NOW = 1_766_400_000;

const CLAIMS: Record<VctId, Record<string, string | number | boolean>> = {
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

interface Req {
  audience: string;
  nonce: string;
  vcts: string[];
  requiredClaims: string[];
  optionalClaims: string[];
}
interface Vector {
  name: string;
  presentation: string;
  request: Req;
  now: number;
  expected: { outcome: string; code: string };
  /** Verifier deps (v5.0); absent = the dep is not passed. */
  issuerKind?: IssuerKind;
  acceptTestEvidence?: boolean;
}
interface VectorFile {
  description: string;
  generatedAt: string;
  issuer: object;
  holderPublicJwk: JWK;
  credentials: Record<string, string>;
  vectors: Vector[];
}

const sign = async (header: object, payload: object, jwk: JWK) =>
  new CompactSign(utf8Encode(JSON.stringify(payload)))
    .setProtectedHeader(header as { alg: string })
    .sign(await importEs256(jwk));

async function main() {
  const kid = await thumbprint(publicJwkFrom(KEYS.issuer));
  const isBridge = (vct: VctId) => (VCTS_BY_KIND.BRIDGE as readonly VctId[]).includes(vct);
  const issue = (vct: VctId, now = NOW) =>
    issueSdJwtVc({
      ...(isBridge(vct) ? { evidence: 'TEST' as const } : {}),
      issuer: ISS,
      vct,
      claims: CLAIMS[vct],
      holderPublicJwk: publicJwkFrom(KEYS.holder),
      statusIdx: 7,
      statusUri: STATUS_URI,
      issuerPrivateJwk: KEYS.issuer,
      issuerKid: kid,
      now,
    });
  const present = (
    credential: string,
    disclose: string[],
    o: Partial<{ aud: string; nonce: string; now: number; key: JWK }> = {},
  ) =>
    createPresentation({
      credential,
      disclose,
      holderPrivateJwk: o.key ?? KEYS.holder,
      audience: o.aud ?? AUD,
      nonce: o.nonce ?? NONCE,
      now: o.now ?? NOW,
    });
  const req = (vcts: string[], requiredClaims: string[], optionalClaims: string[] = []): Req => ({
    audience: AUD,
    nonce: NONCE,
    vcts,
    requiredClaims,
    optionalClaims,
  });
  const kbFor = async (presentedSdJwt: string, key = KEYS.holder) =>
    sign(
      { alg: 'ES256', typ: 'kb+jwt' },
      { iat: NOW, aud: AUD, nonce: NONCE, sd_hash: await sha256B64uAscii(presentedSdJwt) },
      key,
    );

  const credentials: Record<string, string> = {};
  for (const v of Object.values(VCT)) credentials[v] = await issue(v);

  const vectors: Vector[] = [];
  // One valid presentation per seeded policy (required + all optional claims).
  for (const p of SEED_POLICIES) {
    // v1 policies use their first type; the v5.0 rows are shown with their bridge type.
    const vct = p.vcts.find(isBridge) ?? p.vcts[0]!;
    const disclose = [...p.requiredClaims, ...p.optionalClaims];
    vectors.push({
      name: p.version === 1 ? `valid:${p.id}` : `valid:${p.id}@v${p.version}`,
      presentation: await present(credentials[vct]!, disclose),
      request: req([...p.vcts], [...p.requiredClaims], [...p.optionalClaims]),
      now: NOW,
      expected: { outcome: 'VERIFIED', code: 'OK' },
      ...(isBridge(vct) ? { issuerKind: 'BRIDGE' as const, acceptTestEvidence: true } : {}),
    });
  }

  const enr = credentials[VCT.STUDENT_ENROLMENT]!;
  const enrReq = req([VCT.STUDENT_ENROLMENT], ['currentStudent'], ['institutionName']);
  const good = await present(enr, ['currentStudent']);
  const [jwt, ...rest] = enr.split('~');
  const discs = rest.slice(0, -1);
  const [h, p] = jwt!.split('.') as [string, string, string];
  const payload = JSON.parse(Buffer.from(p, 'base64url').toString('utf8'));
  const header = JSON.parse(Buffer.from(h, 'base64url').toString('utf8'));
  const currentStudent = discs[0]!;
  const withJwt = async (issuerJwt: string, ds: string[] = [currentStudent]) => {
    const presented = `${issuerJwt}~${ds.map((d) => d + '~').join('')}`;
    return presented + (await kbFor(presented));
  };
  const bad = (
    name: string,
    presentation: string,
    code: string,
    outcome = 'REJECTED',
    request = enrReq,
    now = NOW,
  ) => vectors.push({ name, presentation, request, now, expected: { outcome, code } });

  bad('step2:no-kb-jwt', good.slice(0, good.lastIndexOf('~') + 1), 'MALFORMED_PRESENTATION');
  bad(
    'step3:typ-vc+sd-jwt',
    await withJwt(await sign({ ...header, typ: 'vc+sd-jwt' }, payload, KEYS.issuer)),
    'BAD_ISSUER_HEADER',
  );
  bad(
    'step3:alg-none',
    await withJwt(`${b64uEncodeString(JSON.stringify({ ...header, alg: 'none' }))}.${p}.`),
    'BAD_ISSUER_HEADER',
  );
  const { _sd_alg: _drop, ...noSdAlg } = payload;
  bad(
    'step4:missing-_sd_alg',
    await withJwt(await sign(header, noSdAlg, KEYS.issuer)),
    'BAD_CREDENTIAL_PAYLOAD',
  );
  bad(
    'step9:bad-signature',
    await withJwt(await sign(header, payload, KEYS.other)),
    'BAD_ISSUER_SIGNATURE',
  );
  bad(
    'step10:expired',
    await present(enr, ['currentStudent'], { now: NOW + 200 * 86400 }),
    'CREDENTIAL_EXPIRED',
    'REJECTED',
    enrReq,
    NOW + 200 * 86400,
  );
  const tampered = b64uEncodeString(JSON.stringify(['salt', 'currentStudent', false]));
  bad('step12:disclosure-not-in-_sd', await withJwt(jwt!, [tampered]), 'BAD_DISCLOSURE');
  bad(
    'step12:duplicate-disclosure',
    await withJwt(jwt!, [currentStudent, currentStudent]),
    'BAD_DISCLOSURE',
  );
  bad(
    'step13:kb-wrong-key',
    await present(enr, ['currentStudent'], { key: KEYS.other }),
    'BAD_HOLDER_PROOF',
  );
  bad(
    'step14:wrong-aud',
    await present(enr, ['currentStudent'], { aud: 'https://evil.example' }),
    'AUDIENCE_MISMATCH',
  );
  bad(
    'step15:wrong-nonce',
    await present(enr, ['currentStudent'], { nonce: 'z'.repeat(43) }),
    'NONCE_MISMATCH',
  );
  bad(
    'step16:stale-kb',
    await present(enr, ['currentStudent'], { now: NOW - 600 }),
    'HOLDER_PROOF_STALE',
  );
  const presentedOne = `${jwt}~${currentStudent}~`;
  const kbOther = await sign(
    { alg: 'ES256', typ: 'kb+jwt' },
    { iat: NOW, aud: AUD, nonce: NONCE, sd_hash: await sha256B64uAscii(`${jwt}~`) },
    KEYS.holder,
  );
  bad('step17:sd_hash-mismatch', presentedOne + kbOther, 'SD_HASH_MISMATCH');
  bad(
    'step21:unrequested-disclosure',
    await present(enr, ['currentStudent', 'programme']),
    'UNREQUESTED_DISCLOSURE',
  );
  bad(
    'step22:required-missing',
    await present(enr, ['institutionName']),
    'REQUIRED_CLAIM_MISSING',
    'INCOMPLETE',
  );
  void createDisclosure;
  vectors.push(
    {
      name: 'step11b:vct-not-allowed-for-kind',
      presentation: good,
      request: enrReq,
      now: NOW,
      expected: { outcome: 'REJECTED', code: 'VCT_NOT_ALLOWED_FOR_ISSUER' },
      issuerKind: 'COMMUNITY',
    },
    {
      name: 'step11c:test-evidence',
      presentation: await present(credentials[VCT.AADHAAR_QR]!, ['ageOver21']),
      request: req([VCT.AADHAAR_QR], ['ageOver21']),
      now: NOW,
      expected: { outcome: 'REJECTED', code: 'TEST_EVIDENCE_NOT_ACCEPTED' },
      issuerKind: 'BRIDGE',
      acceptTestEvidence: false,
    },
  );

  const file = resolve(
    dirname(fileURLToPath(import.meta.url)),
    '../packages/core/test/vectors/vectors.json',
  );
  const old = existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as VectorFile) : undefined;
  const known = new Set(old?.vectors.map((v) => v.name));
  const out: VectorFile = {
    description:
      'ProofPass SD-JWT VC test vectors (SPEC §5.12). Status of every credential is 0 (VALID). TEST KEYS ONLY.',
    generatedAt: old?.generatedAt ?? new Date().toISOString(),
    issuer: { iss: ISS, kid, publicJwk: publicJwkFrom(KEYS.issuer) },
    holderPublicJwk: publicJwkFrom(KEYS.holder),
    credentials: { ...credentials, ...old?.credentials },
    vectors: [...(old?.vectors ?? []), ...vectors.filter((v) => !known.has(v.name))],
  };
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify(out, null, 2) + '\n');
  console.log(
    `wrote ${out.vectors.length} vectors (${known.size} kept) and ${Object.keys(out.credentials).length} credentials to ${file}`,
  );
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
