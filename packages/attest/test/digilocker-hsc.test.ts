/** TA-13: the class 12 statement of marks that DigiLocker generates. All data here is invented. */
import { generateKeyPairSync } from 'node:crypto';
import { VCT } from '@proofpass/core';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  drawMarksheet,
  importKeys,
  makeCertificate,
  signPdf,
  type Identity,
} from '../scripts/marksheet-pdf';
import { maskText } from '../scripts/mask-text';
import { verifyDocumentPdf, type PdfRoot } from '../src/index';
import { digilockerHsc } from '../src/marksheet/profiles/digilocker-hsc';

const AT = new Date('2026-12-23T12:00:00Z');
const BOARD = 'Maharashtra State Board of Secondary and Higher Secondary Education';
const NAME = "Example Holder Three Candidate's Mother's Name Sample";
const OUTCOME = 'Percentage : 81.50 Result : PASS';
/** The lines of the genuine file, in its order, with invented values. */
const LINES = [
  'Digitally signed on',
  'Date : 01/06/2026 11:30:00 IST',
  'Document Identifier : 000000000000',
  `${BOARD}, Pune`,
  'EXAMPLE DIVISIONAL BOARD',
  'HIGHER SECONDARY CERTIFICATE EXAMINATION',
  'FEBRUARY 2025',
  'Statement of Marks',
  'Stream SCIENCE Seat No. X000001',
  'Index No. 0000 Example & Higher Secondary',
  'School No.',
  '00.00.000',
  "Candidate's Full Name",
  '(Surname first)',
  NAME,
  'SUBJECT',
  'CODE SUBJECT NAME MEDIUM MAX MARKS MARKS/GRADE',
  'OBTAINED MARKS/GRADE OBTAINED (in words)',
  '01 ENGLISH ENG 100 078 SEVENTYEIGHT',
  '02 EXAMPLE & STATISTICS ENG 100 085 EIGHTYFIVE',
  '30 ENV. EDU. & WATER SECURITY ENG A',
  '31 HEALTH & PHYSICAL EDUCATION ENG A',
  'TOTAL',
  'MARKS 600 489 FOUR HUNDRED AND EIGHTYNINE',
  OUTCOME,
  'Note:-',
  '1. This is a digital certificate. TEST DOCUMENT, NOT A REAL MARKSHEET. INVENTED PERSON.',
];
const change = (from: string, ...to: string[]) => LINES.flatMap((l) => (l === from ? to : [l]));
const page = (lines = LINES) => lines.join('\n');

describe('TA-13 the fields', () => {
  it('are read from the lines of the page', () => {
    expect(digilockerHsc.matches(page())).toBe(true);
    expect(digilockerHsc.extract(page())).toEqual({
      studentName: 'Example Holder Three',
      institutionOrBoard: BOARD,
      examTitle: 'Higher Secondary Certificate Examination',
      examLevel: 'CLASS_12',
      passingYear: '2025',
      result: 'PASS',
      percentageOrCgpa: '81.50%',
    });
  });
  it('the invented page has the masked lines of the genuine one', () => {
    const masked = maskText(page()).split('\n');
    for (const line of [
      'xxx State Board of Secondary and Higher Secondary Education, xxx',
      'xxx 9999',
      'Stream xxx Seat No. xxx',
      "Candidate's xxx Name",
      '(xxx xxx)',
      "xxx xxx xxx Candidate's Mother's Name xxx",
      'MARKS 999 999 xxx xxx AND xxx',
      'Percentage : 99.99 Result : <result>',
    ])
      expect(masked).toContain(line);
  });
  it('extra spaces and empty lines make no difference', () => {
    const wide = LINES.map((l) => ` ${l.replaceAll(' ', '  ')} `).join('\n\n');
    expect(digilockerHsc.matches(wide)).toBe(true);
    expect(digilockerHsc.extract(wide)).toEqual(digilockerHsc.extract(page()));
  });
  it('another board, examination or document does not match', () => {
    for (const lines of [
      change(
        'HIGHER SECONDARY CERTIFICATE EXAMINATION',
        'SECONDARY SCHOOL CERTIFICATE EXAMINATION',
      ),
      change('Statement of Marks', 'Migration Certificate'),
      change(`${BOARD}, Pune`, 'Example Council of Education'),
      [...LINES, ...LINES],
    ])
      expect(digilockerHsc.matches(page(lines))).toBe(false);
  });
});

describe('TA-13 the signed file', () => {
  let signer: Identity;
  let roots: PdfRoot[];
  const keys = () =>
    importKeys(
      generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey.export({
        type: 'pkcs8',
        format: 'der',
      }),
    );
  const der = (i: Identity) => new Uint8Array(i.certificate.toSchema().toBER(false));

  beforeAll(async () => {
    const root = await makeCertificate({
      commonName: 'Root',
      serial: 1,
      keys: await keys(),
      ca: true,
    });
    const ca = await makeCertificate({
      commonName: 'CA',
      serial: 2,
      keys: await keys(),
      ca: true,
      issuer: root,
    });
    const subCa = await makeCertificate({
      commonName: 'Sub CA',
      serial: 3,
      keys: await keys(),
      ca: true,
      issuer: ca,
    });
    signer = await makeCertificate({
      organisation: 'DIGITAL INDIA CORPORATION',
      commonName: 'DS DIGITAL INDIA CORPORATION',
      serial: 4,
      keys: await keys(),
      issuer: subCa,
    });
    roots = [
      { id: 'cca', evidence: 'OFFICIAL', raw: der(root), intermediates: [der(subCa), der(ca)] },
    ];
  });
  const verify = async (lines = LINES, known = roots) =>
    verifyDocumentPdf(await signPdf(await drawMarksheet({ lines }), signer), known, AT);

  it('gives the claims and nothing else of the page', async () => {
    expect(await verify()).toEqual({
      verdict: 'CRYPTO_VERIFIED',
      reason: 'OK',
      evidence: 'OFFICIAL',
      signerLabel: 'DigiLocker (Digital India Corporation)',
      vct: VCT.MARKSHEET,
      claims: {
        passedClass12: true,
        graduationVerified: false,
        studentName: 'Example Holder Three',
        institutionOrBoard: BOARD,
        examTitle: 'Higher Secondary Certificate Examination',
        passingYear: 2025,
        resultStatus: 'PASS',
        percentageOrCgpa: '81.50%',
      },
    });
  });
  it('the chain needs the known authorities, and the missing one is named', async () => {
    const bare = roots.map((r) => ({ ...r, intermediates: undefined }));
    expect(await verify(LINES, bare)).toEqual({
      verdict: 'UNTRUSTED_OR_UNSIGNED',
      reason: 'CHAIN_NOT_TRUSTED',
      evidence: null,
      signerLabel: null,
      detail: 'Sub CA',
    });
    const upper = roots.map((r) => ({ ...r, intermediates: r.intermediates!.slice(0, 1) }));
    expect(await verify(LINES, upper)).toMatchObject({ detail: 'CA' });
  });
  it.each([
    ['Percentage : 31.20 Result : FAIL', 'FAIL', '31.20%'],
    ['Percentage : -- Result : FAIL', 'FAIL', undefined],
    ['Percentage : Result : FAILED', 'FAIL', undefined],
    ['Percentage : 81.50 Result : WITHHELD', 'OTHER', '81.50%'],
  ])('%s is no pass', async (line, resultStatus, percentage) => {
    const result = await verify(change(OUTCOME, line));
    if (!('claims' in result) || result.vct !== VCT.MARKSHEET) throw new Error(result.reason);
    expect(result.claims).toMatchObject({ passedClass12: false, resultStatus });
    expect(result.claims.percentageOrCgpa).toBe(percentage);
  });
  it('a missing, unclear or repeated field is not guessed: there is no marksheet', async () => {
    for (const lines of [
      change(OUTCOME),
      change(OUTCOME, OUTCOME, 'Percentage : 99.00 Result : PASS'),
      change(OUTCOME, OUTCOME, 'Percentage : 81.50 Result : FAIL'),
      change(OUTCOME, 'Percentage : about 80 Result : PASS'),
      change(NAME, "Candidate's Mother's Name Sample"),
      change('FEBRUARY 2025', 'FEBRUARY'),
    ])
      expect(await verify(lines)).toEqual({
        verdict: 'CRYPTO_VERIFIED',
        reason: 'OK',
        evidence: 'OFFICIAL',
        signerLabel: 'DigiLocker (Digital India Corporation)',
        vct: VCT.SIGNED_DOCUMENT,
        claims: {
          signedBy: 'DIGITAL INDIA CORPORATION',
          issuerRecognised: true,
          trustRoot: 'Root',
          signedOn: '2026-06-01',
          documentType: 'Class 12 marksheet',
          ...(lines.includes(NAME) ? { holderName: 'Example Holder Three' } : {}),
        },
      });
    expect(await verify(change('Statement of Marks', 'Migration Certificate'))).toMatchObject({
      reason: 'OK',
      vct: VCT.DIGILOCKER_DOCUMENT,
      claims: {
        documentVerified: true,
        documentType: 'Migration certificate',
        issuingAuthority: 'DigiLocker / Digital India Corporation',
      },
    });
  });
  it('the general reader finds the same facts when the page differs a little', async () => {
    const result = await verify(change('(Surname first)'));
    expect(result).toMatchObject({
      reason: 'OK',
      vct: VCT.MARKSHEET,
      claims: { studentName: 'Example Holder Three', passedClass12: true, passingYear: 2025 },
    });
  });
});
