/**
 * TA-22 to TA-26: documents of a locker in many layouts (DV-65). Every person, number and date is
 * invented. The pages follow the public layout of these papers; only the class 12 layout of
 * `digilocker-hsc.test.ts` was compared with a genuine file.
 */
import { generateKeyPairSync } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { VCT } from '@proofpass/core';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  append,
  drawMarksheet,
  importKeys,
  makeCertificate,
  signPdf,
  type Identity,
} from '../scripts/marksheet-pdf';
import { isAadhaar } from '../src/documents/facts';
import { readDegree } from '../src/documents/degree';
import { typeOf } from '../src/documents/generic';
import { readLicence } from '../src/documents/licence';
import { linesOf } from '../src/documents/lines';
import { readMarksheet } from '../src/documents/marksheet';
import { loadPdfRoots, PDF_SIGNERS, verifyDocumentPdf, type PdfRoot } from '../src/index';

const AT = new Date('2026-12-24T12:00:00Z');
const page = (text: string) => linesOf(text);
const swap = (text: string, from: string, to: string) => {
  if (!text.includes(from)) throw new Error(`Not there: ${from}`);
  return page(text.replace(from, to));
};

const CBSE_12 = `CENTRAL BOARD OF SECONDARY EDUCATION
SENIOR SCHOOL CERTIFICATE EXAMINATION, 2023
MARKS STATEMENT CUM CERTIFICATE
This is to certify that EXAMPLE HOLDER FOUR
Roll No. 00000001
Mother's Name SAMPLE PARENT ONE
Father's / Guardian's Name SAMPLE PARENT TWO
School 00000 EXAMPLE SENIOR SECONDARY SCHOOL
SUB CODE SUBJECT THEORY PRACTICAL TOTAL POSITIONAL GRADE
301 ENGLISH CORE 070 020 090 NINETY A1
Result PASS
Controller of Examinations`;
const CBSE_10 = `CENTRAL BOARD OF SECONDARY EDUCATION
SECONDARY SCHOOL EXAMINATION, 2021
MARKS STATEMENT CUM CERTIFICATE
This is to certify that
EXAMPLE HOLDER FOUR
Roll No. 00000001
School 00000 EXAMPLE SENIOR SECONDARY SCHOOL
Result : PASS`;
const ICSE = `COUNCIL FOR THE INDIAN SCHOOL CERTIFICATE EXAMINATIONS
INDIAN CERTIFICATE OF SECONDARY EDUCATION EXAMINATION
YEAR 2022
STATEMENT OF MARKS
Name EXAMPLE HOLDER FIVE
Unique ID 0000001
SUBJECTS PERCENTAGE MARKS
ENGLISH 91 NINE ONE
RESULT: PASS CERTIFICATE AWARDED`;
const ISC = ICSE.replace(
  'INDIAN CERTIFICATE OF SECONDARY EDUCATION EXAMINATION',
  'INDIAN SCHOOL CERTIFICATE EXAMINATION',
);
const SSC = `Maharashtra State Board of Secondary and Higher Secondary Education, Pune
SECONDARY SCHOOL CERTIFICATE EXAMINATION
MARCH 2022
Statement of Marks
Candidate's Full Name
(Surname first)
Example Holder Six Candidate's Mother's Name Sample
Percentage : 85.20 Result : PASS`;
const KARNATAKA = `KARNATAKA SCHOOL EXAMINATION AND ASSESSMENT BOARD
PRE-UNIVERSITY EXAMINATION APRIL 2024
MARKS CARD / STATEMENT OF MARKS
Name of the Candidate : EXAMPLE HOLDER SEVEN Reg. No : 0000001
Name of the Mother : SAMPLE PARENT ONE
Final Result : FIRST CLASS
Percentage : 72`;
const UP = `BOARD OF HIGH SCHOOL AND INTERMEDIATE EDUCATION UTTAR PRADESH
INTERMEDIATE EXAMINATION - 2020
MARKSHEET
Candidate's Name EXAMPLE HOLDER EIGHT
Father's Name SAMPLE PARENT TWO
Result FAILED`;

describe('TA-22 marksheets of several boards', () => {
  it.each([
    ['CBSE class 12', CBSE_12, true, 'PASS', 'EXAMPLE HOLDER FOUR', 2023, undefined],
    ['CBSE class 10', CBSE_10, false, 'PASS', 'EXAMPLE HOLDER FOUR', 2021, undefined],
    ['ICSE', ICSE, false, 'PASS', 'EXAMPLE HOLDER FIVE', 2022, undefined],
    ['ISC', ISC, true, 'PASS', 'EXAMPLE HOLDER FIVE', 2022, undefined],
    ['Maharashtra SSC', SSC, false, 'PASS', 'Example Holder Six', 2022, '85.20%'],
    ['Karnataka PUC', KARNATAKA, true, 'PASS', 'EXAMPLE HOLDER SEVEN', 2024, '72%'],
    ['Uttar Pradesh', UP, false, 'FAIL', 'EXAMPLE HOLDER EIGHT', 2020, undefined],
  ])('%s', (_name, text, passedClass12, resultStatus, studentName, passingYear, marks) => {
    const document = readMarksheet(page(text), AT);
    expect(document?.vct).toBe(VCT.MARKSHEET);
    expect(document!.claims).toMatchObject({
      passedClass12,
      graduationVerified: false,
      studentName,
      institutionOrBoard: page(text)[0],
      passingYear,
      resultStatus,
    });
    expect((document!.claims as { percentageOrCgpa?: string }).percentageOrCgpa).toBe(marks);
  });
  it('the title has no date', () => {
    const title = (text: string) =>
      (readMarksheet(page(text), AT)!.claims as { examTitle: string }).examTitle;
    expect(title(CBSE_12)).toBe('SENIOR SCHOOL CERTIFICATE EXAMINATION');
    expect(title(KARNATAKA)).toBe('PRE-UNIVERSITY EXAMINATION');
    expect(title(UP)).toBe('INTERMEDIATE EXAMINATION');
  });
  it('the school of a class 10 candidate does not make it class 12', () => {
    expect(readMarksheet(page(CBSE_10), AT)!.claims).toMatchObject({ passedClass12: false });
  });
  it.each([
    ['another class in a second heading', '\nSECONDARY SCHOOL EXAMINATION, 2021'],
    ['another year', '\nYear of passing: 2019'],
    ['another name', '\nName: SOMEBODY ELSE'],
    ['another result', '\nResult : FAIL'],
    ['it is another paper', '\nMIGRATION CERTIFICATE'],
  ])('a contradiction gives nothing: %s', (_name, extra) =>
    expect(readMarksheet(page(CBSE_12 + extra), AT)).toBeNull(),
  );
  it('a missing value, or a heading for both classes, gives nothing', () => {
    for (const lines of [
      swap(CBSE_12, 'CENTRAL BOARD OF SECONDARY EDUCATION', 'EXAMPLE OFFICE'),
      swap(CBSE_12, ', 2023', ''),
      swap(CBSE_12, 'EXAMPLE HOLDER FOUR', ''),
      swap(CBSE_12, 'Result PASS', ''),
      swap(CBSE_12, 'MARKS STATEMENT CUM CERTIFICATE', 'NOTICE'),
      swap(CBSE_12, 'SENIOR SCHOOL', 'SECONDARY AND HIGHER SECONDARY SCHOOL'),
    ])
      expect(readMarksheet(lines, AT)).toBeNull();
  });
  it('only fixed words are a pass', () => {
    const status = (result: string) => {
      const claims = readMarksheet(swap(CBSE_12, 'Result PASS', `Result : ${result}`), AT)?.claims;
      return claims && (claims as { resultStatus: string }).resultStatus;
    };
    expect(['PASSED', 'Pass.', 'Second Division'].map(status)).toEqual(['PASS', 'PASS', 'PASS']);
    expect(['COMPARTMENT', 'WITHHELD', 'NOT PASS', 'PASS PENDING'].map(status)).toEqual(
      Array(4).fill('OTHER'),
    );
    expect(status('PASS CERTIFICATE NOT AWARDED')).toBe('FAIL');
  });
  it('the name of a parent is never taken', () => {
    const lines = swap(KARNATAKA, 'Name of the Candidate : EXAMPLE HOLDER SEVEN', 'Candidate');
    expect(readMarksheet(lines, AT)).toBeNull();
  });
});

const MU_DEGREE = `UNIVERSITY OF MUMBAI
We, the Chancellor, the Vice-Chancellor and Members of the Management Council
of the University of Mumbai, certify that
EXAMPLE HOLDER NINE
having been examined and found duly qualified in the examination held in May 2023
the degree of
Bachelor of Engineering
in Computer Engineering
in the First Class with Distinction
has been conferred on him at the Convocation held in the year 2024`;
const MU_GRADES = `University of Mumbai
GRADE CARD
Examination : B.E. (Computer Engineering) SEM VIII (CBCS) HELD IN MAY 2023
Name : /EXAMPLE HOLDER NINE
Seat No : 0000001
SGPI : 9.10 CGPI : 8.45
RESULT : PASS
The degree will be awarded at the convocation.`;
const OTHER_DEGREE = `EXAMPLE STATE UNIVERSITY
DEGREE CERTIFICATE
This is to certify that Example Holder Ten has been awarded the degree of Master of Science
Year of passing : 2021`;

describe('TA-23 degrees', () => {
  it('University of Mumbai, convocation certificate', () => {
    expect(readDegree(page(MU_DEGREE), AT)).toEqual({
      vct: VCT.DEGREE_CERTIFICATE,
      claims: {
        degreeAwarded: true,
        completionStatus: 'CONFERRED',
        studentName: 'EXAMPLE HOLDER NINE',
        institutionName: 'University of Mumbai',
        degreeName: 'Bachelor of Engineering in Computer Engineering',
        graduationYear: 2024,
      },
    });
  });
  it('University of Mumbai, last semester: passed, but not yet awarded', () => {
    expect(readDegree(page(MU_GRADES), AT)!.claims).toEqual({
      degreeAwarded: false,
      completionStatus: 'FINAL_YEAR_PASSED',
      studentName: 'EXAMPLE HOLDER NINE',
      institutionName: 'University of Mumbai',
      degreeName: 'Bachelor of Engineering (Computer Engineering)',
      graduationYear: 2023,
      percentageOrCgpa: '8.45 CGPA',
    });
    expect(readDegree(swap(MU_GRADES, 'RESULT : PASS', 'RESULT : FAIL'), AT)!.claims).toMatchObject(
      {
        degreeAwarded: false,
        completionStatus: 'NOT_COMPLETED',
      },
    );
  });
  it('another university', () => {
    expect(readDegree(page(OTHER_DEGREE), AT)!.claims).toMatchObject({
      degreeAwarded: true,
      studentName: 'Example Holder Ten',
      institutionName: 'EXAMPLE STATE UNIVERSITY',
      degreeName: 'Master of Science',
      graduationYear: 2021,
    });
  });
  it('an earlier semester, an open result or a paper before the degree is no degree', () => {
    for (const lines of [
      swap(MU_GRADES, 'SEM VIII', 'SEM VI'),
      swap(MU_GRADES, 'SEM VIII ', ''),
      swap(MU_GRADES, 'RESULT : PASS', 'RESULT : A.T.K.T.'),
      swap(OTHER_DEGREE, 'DEGREE CERTIFICATE', 'PROVISIONAL DEGREE CERTIFICATE'),
      swap(OTHER_DEGREE, 'has been awarded', 'has not been awarded'),
      swap(OTHER_DEGREE, 'has been awarded', 'has applied for'),
      swap(OTHER_DEGREE, 'EXAMPLE STATE UNIVERSITY', 'EXAMPLE TRAINING CENTRE'),
      swap(OTHER_DEGREE, 'Year of passing : 2021', ''),
    ])
      expect(readDegree(lines, AT)).toBeNull();
  });
});

const AADHAAR = `Government of India
Unique Identification Authority of India
Name : Example Holder Eleven
Date of Birth : 25/12/2005
Gender : FEMALE
Address : S/O Sample Parent, 1 Goa Street, Example Nagar, Mumbai, Maharashtra - 400001
XXXX XXXX 0000`;

describe('TA-24 the Aadhaar PDF of DigiLocker', () => {
  it('is recognised in both layouts, and nothing is read from it', () => {
    const card = `UIDAI
Example Holder Eleven
जन्म तारीख/DOB: 25/12/2004
महिला/ FEMALE
0000 0000 0000`;
    expect([AADHAAR, card].map((text) => isAadhaar(page(text)))).toEqual([true, true]);
  });
  it('another paper that mentions Aadhaar is not one', () => {
    for (const text of [LICENCE, `${CBSE_12}\nAadhaar XXXX XXXX 0000`, MU_DEGREE])
      expect(isAadhaar(page(text))).toBe(false);
  });
});

const LICENCE = `INDIAN UNION DRIVING LICENCE
ISSUED BY EXAMPLE STATE
DL No : ZZ00 20200000001
Name : Example Holder Twelve S/D/W of : Sample Parent
Date of Birth : 24-12-2005 Blood Group : O+
Date of Issue : 01-10-2024
Validity (NT) : 14-Aug-2041 Validity (TR) : 01-01-2020
Status : ACTIVE
Address : 1 Example Street`;

describe('TA-26 any other document', () => {
  it('has a type from a fixed list, never text of the page', () => {
    const types: [string, string][] = [
      [
        'EXAMPLE OFFICE\nINCOME CERTIFICATE\nof Example Holder\nAadhaar card attached',
        'Income certificate',
      ],
      ['Permanent Account Number', 'PAN record'],
      ["LEARNER'S LICENCE", "Learner's licence"],
      ['CERTIFICATE OF REGISTRATION\nInsurance policy 0000', 'Registration certificate'],
      ['PROVISIONAL DEGREE CERTIFICATE', 'Provisional degree certificate'],
      ['Certificate for Example Holder Thirteen', 'Other document'],
      ['', 'Other document'],
    ];
    for (const [text, type] of types) expect([text, typeOf(page(text))]).toEqual([text, type]);
  });

  let signer: Identity;
  let renewed: Identity;
  let roots: PdfRoot[];
  const newKeys = () =>
    importKeys(
      generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey.export({
        type: 'pkcs8',
        format: 'der',
      }),
    );
  const DIC = {
    organisation: 'DIGITAL INDIA CORPORATION',
    commonName: 'DS DIGITAL INDIA CORPORATION',
  };
  beforeAll(async () => {
    const authority = (commonName: string, serial: number, issuer?: Identity) =>
      newKeys().then((keys) => makeCertificate({ commonName, serial, keys, issuer, ca: true }));
    const root = await authority('Unit root', 1);
    const known = await authority('ProDigiSign Sub CA DSC 2022', 2, root);
    const unknown = await authority('Another Sub CA', 3, root);
    signer = await makeCertificate({ ...DIC, serial: 4, keys: await newKeys(), issuer: known });
    renewed = await makeCertificate({
      organisation: 'Digital  India Corporation.',
      commonName: 'DS DIGITAL INDIA CORPORATION 2',
      serial: 5,
      keys: await newKeys(),
      issuer: unknown,
    });
    const der = (i: Identity) => new Uint8Array(i.certificate.toSchema().toBER(false));
    // The place of CCA India 2022, so that the entries of the app apply as they are.
    roots = [
      {
        id: 'cca-2022',
        evidence: 'OFFICIAL',
        raw: der(root),
        intermediates: [der(known), der(unknown)],
      },
    ];
  });
  /** As DigiLocker prints it under every paper. */
  const NOTES = ['Note:', '1. This document is generated by DigiLocker.'];
  const signed = async (text: string, who = signer) =>
    signPdf(await drawMarksheet({ lines: [...text.split('\n'), ...NOTES] }), who);

  it('a renewed DigiLocker certificate is accepted, also from another authority', async () => {
    const text = 'EXAMPLE OFFICE\nINCOME CERTIFICATE\nExample Holder Thirteen';
    const expected = {
      verdict: 'CRYPTO_VERIFIED',
      reason: 'OK',
      evidence: 'OFFICIAL',
      signerLabel: 'DigiLocker (Digital India Corporation)',
      vct: VCT.DIGILOCKER_DOCUMENT,
      claims: {
        documentVerified: true,
        documentType: 'Income certificate',
        issuingAuthority: 'DigiLocker / Digital India Corporation',
      },
    };
    expect(await verifyDocumentPdf(await signed(text), roots, AT)).toEqual(expected);
    expect(await verifyDocumentPdf(await signed(text, renewed), roots, AT)).toEqual(expected);
    expect((await verifyDocumentPdf(await signed(text), [], AT)).reason).toBe('CHAIN_NOT_TRUSTED');
  });
  it.each([
    ['marksheet', CBSE_12, VCT.MARKSHEET],
    ['degree', MU_DEGREE, VCT.DEGREE_CERTIFICATE],
    ['grade card', MU_GRADES, VCT.DEGREE_CERTIFICATE],
    ['licence', LICENCE, VCT.DRIVING_LICENCE],
  ])('a signed %s, and the same file changed', async (_name, text, vct) => {
    const pdf = await signed(text);
    expect(await verifyDocumentPdf(pdf, roots, AT)).toMatchObject({ reason: 'OK', vct });
    const changed = Uint8Array.from(pdf);
    changed[600]! ^= 1;
    expect(await verifyDocumentPdf(changed, roots, AT)).toMatchObject({
      verdict: 'TAMPERED_SIGNATURE',
      evidence: null,
    });
    expect(await verifyDocumentPdf(append(pdf, '\n%'), roots, AT)).not.toHaveProperty('claims');
  });
  it('TA-25 a driving licence that cannot be read in full gives its kind and holder, and says why', async () => {
    const unclear = LICENCE.replace('Status : ACTIVE', 'Status : UNDER REVIEW');
    const result = await verifyDocumentPdf(await signed(unclear), roots, AT);
    expect(result).toMatchObject({
      vct: VCT.SIGNED_DOCUMENT,
      claims: { documentType: 'Driving licence', holderName: 'Example Holder Twelve' },
      incomplete: ['LICENCE_STATUS'],
    });
    expect(JSON.stringify(result)).not.toMatch(/ZZ00|2005|2041|age|O\+|Street|Parent/);
  });
  it('TA-25 the number, address, blood group and birth date of a licence are not kept', async () => {
    const result = await verifyDocumentPdf(await signed(LICENCE), roots, AT);
    expect(JSON.stringify(result)).not.toMatch(/ZZ00|2005|Street|Parent|O\+/);
  });
  it('TA-24 a signed Aadhaar PDF is sent to its own tab', async () => {
    expect(await verifyDocumentPdf(await signed(AADHAAR), roots, AT)).toEqual({
      verdict: 'CRYPTO_VERIFIED',
      reason: 'AADHAAR_PDF',
      evidence: 'OFFICIAL',
      signerLabel: 'DigiLocker (Digital India Corporation)',
    });
  });
  it('a document without readable text says only who signed it', async () => {
    const pdf = await signPdf(await drawMarksheet({ lines: [' '], pages: 11 }), signer);
    expect(await verifyDocumentPdf(pdf, roots, AT)).toMatchObject({
      vct: VCT.SIGNED_DOCUMENT,
      claims: {
        signedBy: 'DIGITAL INDIA CORPORATION',
        issuerRecognised: true,
        trustRoot: 'Unit root',
        signedOn: '2026-06-01',
      },
    });
  });

  it.each([
    ['marksheet-10', { resultStatus: 'PASS', passedClass12: false }],
    [
      'degree',
      { degreeAwarded: true, degreeName: 'Bachelor of Engineering in Computer Engineering' },
    ],
    ['licence', { licenceValid: true, licenceStatus: 'ACTIVE', name: 'Demo Holder One' }],
    ['income', { documentType: 'Income certificate', issuingAuthority: 'ProofPass Test Locker' }],
  ])('the test file %s is test evidence', async (name, claims) => {
    const at = (path: string) => readFileSync(resolve(import.meta.dirname, path));
    const read = (path: string) => at(`../certs/${path}`);
    const pdf = at(`../../../apps/platform/public/demo/locker-${name}.pdf`);
    const demo = loadPdfRoots(read, { trustDemoCa: true });
    expect(await verifyDocumentPdf(pdf, demo, AT, PDF_SIGNERS)).toMatchObject({
      evidence: 'TEST',
      signerLabel: 'ProofPass Test Locker',
      claims,
    });
    const live = loadPdfRoots(read, { trustDemoCa: false });
    expect((await verifyDocumentPdf(pdf, live, AT)).reason).toBe('CHAIN_NOT_TRUSTED');
  });
});
