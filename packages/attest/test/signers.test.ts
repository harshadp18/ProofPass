/**
 * TA-33 to TA-35: the second signer of DigiLocker, certificates that ended after the signature, driving
 * licences, and what the wallet recognises before a file is sent (DV-73, DV-74). The files are made here
 * in the shape of two genuine ones: no envelope but the signer's own certificate, and dates as printed
 * by `inspect`. Every person, mark and key is invented.
 */
import { createHash, generateKeyPairSync, X509Certificate } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { SEED_POLICIES, VCT } from '@proofpass/core';
import { beforeAll, describe, expect, it } from 'vitest';
import { DEGREE, INCOME, LICENCE, MARKSHEET_10 } from '../scripts/locker-pages';
import {
  drawMarksheet,
  importKeys,
  makeCertificate,
  signPdf,
  type Identity,
} from '../scripts/marksheet-pdf';
import { namesUidai, paperOf } from '../src/browser';
import {
  loadPdfRoots,
  PDF_SIGNERS,
  signerFacts,
  verifyDocumentPdf,
  type PdfRoot,
} from '../src/index';
import { buildChain, parseCertificate } from '../src/marksheet/chain';
import { readPages } from '../src/marksheet/text';
import { CCA_STORE } from '../src/trust/cca-store.generated';

const AT = new Date('2026-12-24T12:00:00Z');
const NEGD = 'NATIONAL E-GOVERNANCE DIVISION';
const SUB_CA = 'SafeScrypt sub-CA for Document Signer 2022';
/** The dates of the genuine certificate; the time of the signature is invented. */
const DATES = { from: '2023-08-22T08:21:46Z', to: '2026-02-11T07:57:28Z' };
const SIGNED_AT = new Date('2025-09-03T12:00:00Z');

const HSC = [
  'Maharashtra State Board of Secondary and Higher Secondary Education, Pune',
  'HIGHER SECONDARY CERTIFICATE EXAMINATION',
  'FEBRUARY 2025',
  'Statement of Marks',
  "Candidate's Full Name : Example Holder Twenty",
  "Candidate's Mother's Name : Sample",
  'Percentage : 78.17',
  'Result : PASS',
  'TEST PAGE, NOT A REAL MARKSHEET. INVENTED PERSON.',
];

let serial = 1;
const make = (input: Partial<Parameters<typeof makeCertificate>[0]> & { commonName: string }) =>
  importKeys(
    generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey.export({
      type: 'pkcs8',
      format: 'der',
    }),
  ).then((keys) => makeCertificate({ keys, serial: serial++, ...input }));
const der = (i: Identity) => new Uint8Array(i.certificate.toSchema().toBER(false));

let subCa: Identity;
let negd: Identity;
let ministry: Identity;
let company: Identity;
let roots: PdfRoot[];
let withoutSubCa: PdfRoot[];
beforeAll(async () => {
  const ca = { ca: true, keyUsage: 0x06, from: '2022-02-01T00:00:00Z' };
  const root = await make({ commonName: 'Unit CCA India 2022', ...ca });
  const licensed = await make({ commonName: 'SafeScrypt CA 2022', issuer: root, ...ca });
  subCa = await make({ commonName: SUB_CA, issuer: licensed, ...ca });
  const signer = (organisation: string, dates = {}) =>
    make({
      organisation,
      commonName: `DS ${organisation} 1`,
      issuer: subCa,
      keyUsage: 0xc0,
      ...dates,
    });
  negd = await signer(NEGD, DATES);
  ministry = await signer('MINISTRY OF ROAD TRANSPORT AND HIGHWAYS');
  company = await signer('Example Road Papers Private Limited');
  // The place of CCA India 2022, so that the entries of the app apply as they are.
  const store = (...intermediates: Uint8Array[]): PdfRoot[] => [
    { id: 'cca-2022', evidence: 'OFFICIAL', raw: der(root), intermediates },
  ];
  roots = store(der(licensed), der(subCa));
  withoutSubCa = store(der(licensed));
});
const signed = async (lines: string[], who: Identity, signingTime = SIGNED_AT) =>
  signPdf(await drawMarksheet({ lines }), who, { signingTime });
const verify = (pdf: Uint8Array, known = roots) => verifyDocumentPdf(pdf, known, AT);

describe('TA-33 a file that NeGD signed for DigiLocker', () => {
  it('failed only because its sub-CA was missing, and says which one', async () => {
    expect(await verify(await signed(HSC, negd), withoutSubCa)).toEqual({
      verdict: 'UNTRUSTED_OR_UNSIGNED',
      reason: 'CHAIN_NOT_TRUSTED',
      evidence: null,
      signerLabel: null,
      detail: SUB_CA,
    });
  });
  it('gives the facts, and names the division and not the board as the signer', async () => {
    expect(await verify(await signed(HSC, negd))).toEqual({
      verdict: 'CRYPTO_VERIFIED',
      reason: 'OK',
      evidence: 'OFFICIAL',
      signerLabel: 'DigiLocker (National e-Governance Division, NeGD)',
      vct: VCT.MARKSHEET,
      claims: {
        passedClass12: true,
        graduationVerified: false,
        studentName: 'Example Holder Twenty',
        institutionOrBoard: 'Maharashtra State Board of Secondary and Higher Secondary Education',
        examTitle: 'Higher Secondary Certificate Examination',
        passingYear: 2025,
        resultStatus: 'PASS',
        percentageOrCgpa: '78.17%',
      },
    });
  });
  it('a changed byte is still refused', async () => {
    const pdf = await signed(HSC, negd);
    pdf[600]! ^= 1;
    expect((await verify(pdf)).reason).toBe('DIGEST_MISMATCH');
    expect(await signerFacts(pdf, AT)).toBeNull();
  });
  it('only the exact name counts', async () => {
    for (const organisation of [`${NEGD} SERVICES`, 'NATIONAL E-GOVERNANCE', `M/S ${NEGD}`]) {
      const other = await make({ organisation, commonName: 'DS', issuer: subCa, ...DATES });
      expect(await verify(await signed(HSC, other))).toMatchObject({
        vct: VCT.SIGNED_DOCUMENT,
        claims: { issuerRecognised: false },
      });
    }
  });
});

describe('TA-33 a certificate that has ended since then', () => {
  it('is accepted for a signature inside its dates, and the end is shown', async () => {
    for (const inside of [SIGNED_AT, new Date(DATES.from), new Date(DATES.to)]) {
      const pdf = await signed(HSC, negd, inside);
      expect((await verify(pdf)).reason).toBe('OK');
      expect(await signerFacts(pdf, AT)).toMatchObject({
        organisation: NEGD,
        issuer: SUB_CA,
        validFrom: '2023-08-22',
        validTo: '2026-02-11',
        validWhenSigned: true,
        expiredSince: true,
      });
    }
    const facts = await signerFacts(await signed(HSC, negd), AT);
    expect(facts?.signedOn).toBe('2025-09-03');
  });
  it('is refused for a signature before or after its dates, although the rest is right', async () => {
    for (const outside of [
      '2023-08-22T08:21:45Z',
      '2026-02-11T07:57:29Z',
      '2026-12-01T00:00:00Z',
    ]) {
      const pdf = await signed(HSC, negd, new Date(outside));
      expect(await verify(pdf)).toMatchObject({
        verdict: 'UNTRUSTED_OR_UNSIGNED',
        reason: 'CHAIN_NOT_TRUSTED',
      });
      expect(await signerFacts(pdf, AT)).toMatchObject({
        validWhenSigned: false,
        expiredSince: false,
      });
    }
  });
  it('a time in the future proves nothing: then the day of the check decides', async () => {
    const pdf = await signed(HSC, negd, new Date('2027-01-01T00:00:00Z'));
    expect((await verify(pdf)).reason).toBe('CHAIN_NOT_TRUSTED');
    expect(await signerFacts(pdf, AT)).toMatchObject({ signedOn: null, validWhenSigned: false });
  });
  it('a certificate that is still valid is not called expired', async () => {
    const pdf = await signed(LICENCE, ministry, new Date('2026-06-01T00:00:00Z'));
    expect(await signerFacts(pdf, AT)).toMatchObject({
      validWhenSigned: true,
      expiredSince: false,
    });
  });
});

describe('TA-33 the real store', () => {
  it('both issuers of DigiLocker signers lead to the pinned CCA India 2022', () => {
    const pinned = loadPdfRoots(
      (path) => readFileSync(resolve(import.meta.dirname, '../certs', path)),
      { trustDemoCa: false },
    );
    for (const [subject, sha256] of [
      [SUB_CA, 'a6b15c49c2941033dd455db0194f070d61c949b8c2636664a65bdfd8ad36308e'],
      [
        'ProDigiSign Sub CA DSC 2022',
        '428dba4d979eb50cfbe3aee9e89f74760118858523715fd291f852e65f4c730f',
      ],
    ] as const) {
      const entry = CCA_STORE.find((c) => c.sha256 === sha256)!;
      expect(entry.subject).toBe(subject);
      const raw = Buffer.from(entry.der, 'base64');
      expect(createHash('sha256').update(new X509Certificate(raw).raw).digest('hex')).toBe(sha256);
      expect(buildChain(parseCertificate(raw), [], pinned, SIGNED_AT).root?.id).toBe('cca-2022');
    }
  });
  it('names that no genuine file has confirmed are marked, and issue only their own papers', () => {
    const unconfirmed = PDF_SIGNERS.filter((s) => s.confirmed === false);
    expect(unconfirmed.map((s) => s.id)).toEqual(['morth', 'cbse', 'cisce', 'msbshse', 'mumbai']);
    for (const s of unconfirmed) expect(s.mayIssue.length).toBeLessThan(3);
    expect(
      PDF_SIGNERS.filter((s) => s.evidence === 'OFFICIAL' && !s.confirmed && s.authority),
    ).toHaveLength(2);
  });
});

describe('TA-34 driving licence', () => {
  const policy = SEED_POLICIES.find((p) => p.id === 'driving-licence-check')!;
  it('of a known signer answers the policy', async () => {
    for (const who of [ministry, negd]) {
      const result = await verify(await signed(LICENCE, who, new Date('2026-02-01T00:00:00Z')));
      expect(result).toMatchObject({
        reason: 'OK',
        vct: VCT.DRIVING_LICENCE,
        claims: { licenceValid: true, licenceStatus: 'ACTIVE', validUntil: '2041-08-14' },
        notAfter: Date.parse('2041-08-14T18:30:00Z') / 1000,
      });
      if (!('claims' in result)) throw new Error('refused');
      expect(policy.vcts).toContain(result.vct);
      for (const claim of policy.requiredClaims) expect(result.claims).toHaveProperty(claim);
    }
  });
  it('of another company never does', async () => {
    const result = await verify(await signed(LICENCE, company, new Date('2026-06-01T00:00:00Z')));
    expect(result).toMatchObject({ vct: VCT.SIGNED_DOCUMENT });
    expect(policy.vcts).not.toContain((result as { vct: string }).vct);
    expect(JSON.stringify(result)).not.toMatch(/Demo Holder|2041|ACTIVE/);
  });
  it('the ministry gives no marks and no degree', async () => {
    for (const page of [MARKSHEET_10, DEGREE, HSC])
      expect(
        await verify(await signed(page, ministry, new Date('2026-06-01T00:00:00Z'))),
      ).toMatchObject({
        vct: VCT.SIGNED_DOCUMENT,
      });
  });
});

describe('TA-35 what the wallet recognises before a file is sent', () => {
  it('is the paper that the bridge finds', async () => {
    for (const [page, kind, type, vct] of [
      [HSC, 'MARKSHEET', 'Class 12 marksheet', VCT.MARKSHEET],
      [MARKSHEET_10, 'MARKSHEET', 'Class 10 marksheet', VCT.MARKSHEET],
      [DEGREE, 'DEGREE', 'Degree certificate', VCT.DEGREE_CERTIFICATE],
      [LICENCE, 'LICENCE', 'Driving licence', VCT.DRIVING_LICENCE],
      [INCOME, 'LISTED', 'Income certificate', VCT.DIGILOCKER_DOCUMENT],
      [['EXAMPLE OFFICE', 'A paper'], 'UNKNOWN', 'Other document', VCT.SIGNED_DOCUMENT],
    ] as const) {
      const pdf = await signed([...page], negd);
      expect(paperOf((await readPages(pdf))!, AT)).toEqual({ kind, type });
      expect(await verify(pdf)).toMatchObject({ reason: 'OK', vct });
    }
  });
  it('an Aadhaar PDF', async () => {
    const pdf = await signed(['Unique Identification Authority of India', 'XXXX XXXX 0000'], negd);
    expect(paperOf((await readPages(pdf))!, AT).kind).toBe('AADHAAR');
    expect((await verify(pdf)).reason).toBe('AADHAAR_PDF');
    expect(namesUidai(pdf)).toBe(false);
  });
  it('an Aadhaar PDF whose headings are pictures: by its labels, or by its signer', async () => {
    const labels = ['Example Holder', 'DOB: 01/01/2000', 'MALE', '0000 0000 0000'];
    const change = (at: number, line: string) => labels.map((l, i) => (i === at ? line : l));
    const read = async (lines: string[]) =>
      paperOf((await readPages(await signed(lines, negd)))!, AT).kind;
    expect(await read(labels)).toBe('AADHAAR');
    expect(await read(change(3, 'XXXX XXXX 0000'))).toBe('AADHAAR');
    // One sign alone is not enough, and another grouping is another number.
    for (const other of [
      change(1, 'Issued: 01/01/2000'),
      change(2, 'Class 12'),
      change(3, '00-0000-0000-0000'),
    ])
      expect([other, await read(other)]).toEqual([other, 'UNKNOWN']);
    const uidai = await make({ organisation: 'UIDAI', commonName: 'DS UIDAI 1', issuer: subCa });
    for (const options of [{}, { subFilter: 'adbe.x509.rsa_sha1' }])
      expect(
        namesUidai(await signPdf(await drawMarksheet({ lines: ['A page'] }), uidai, options)),
      ).toBe(true);
  });
});
