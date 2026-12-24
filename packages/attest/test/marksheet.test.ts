import { generateKeyPairSync } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { VCT } from '@proofpass/core';
import { PDFDocument } from 'pdf-lib';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  append,
  drawMarksheet,
  importKeys,
  makeCertificate,
  signPdf,
  SIGNED_AT,
  type Identity,
  type MarksheetText,
  type SignOptions,
} from '../scripts/marksheet-pdf';
import { maskText } from '../scripts/mask-text';
import {
  loadPdfRoots,
  PDF_SIGNERS,
  verifyDocumentPdf,
  type PdfRoot,
  type PdfSigner,
} from '../src/index';
import { fingerprintOf } from '../src/marksheet/chain';

const CERTS = resolve(import.meta.dirname, '../certs');
const DEMO = resolve(import.meta.dirname, '../../../apps/platform/public/demo');
const read = (path: string) => readFileSync(resolve(CERTS, path));
const fixture = (name: string) => readFileSync(resolve(DEMO, `marksheet-${name}.pdf`));
const demoRoots = loadPdfRoots(read, { trustDemoCa: true });
const AT = new Date('2026-12-22T12:00:00Z');

const BOARD = { organisation: 'Demo State Board', commonName: 'Demo State Board Document Signer' };
let root: Identity;
let board: Identity;
let roots: PdfRoot[];

const newKeys = () => {
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  return importKeys(privateKey.export({ type: 'pkcs8', format: 'der' }));
};
beforeAll(async () => {
  root = await makeCertificate({
    commonName: 'Unit root',
    serial: 1,
    keys: await newKeys(),
    ca: true,
  });
  board = await makeCertificate({ ...BOARD, serial: 2, keys: await newKeys(), issuer: root });
  const raw = new Uint8Array(root.certificate.toSchema().toBER(false));
  roots = [{ id: 'demo-root', evidence: 'TEST', raw }];
});

const signed = async (text: MarksheetText = {}, options: SignOptions = {}, who = board) =>
  signPdf(await drawMarksheet(text), who, options);
const verify = (pdf: Uint8Array, at = AT) => verifyDocumentPdf(pdf, roots, at);
const reasonOf = async (pdf: Uint8Array, at = AT) => (await verify(pdf, at)).reason;
const claimsOf = async (text: MarksheetText) => {
  const result = await verify(await signed(text));
  if (!('claims' in result)) throw new Error(result.reason);
  return result.claims;
};
const NOTHING_KNOWN = { evidence: null, signerLabel: null };

describe('TA-09 genuine marksheet', () => {
  it('returns the claims', async () => {
    expect(await verifyDocumentPdf(fixture('good'), demoRoots, AT)).toEqual({
      verdict: 'CRYPTO_VERIFIED',
      reason: 'OK',
      evidence: 'TEST',
      signerLabel: 'Demo State Board',
      vct: VCT.MARKSHEET,
      claims: {
        passedClass12: true,
        graduationVerified: false,
        studentName: 'Demo Holder Two',
        institutionOrBoard: 'Demo State Board',
        examTitle: 'Higher Secondary Certificate (Class XII)',
        passingYear: 2025,
        resultStatus: 'PASS',
        percentageOrCgpa: '81.50%',
      },
    });
  });
  it.each([{ subFilter: 'ETSI.CAdES.detached' }, { hash: 'SHA-512' as const }])(
    'accepts %o',
    async (options) => expect(await reasonOf(await signed({}, options))).toBe('OK'),
  );
});

describe('TA-10 changed files', () => {
  it('one byte inside the signed range', async () => {
    expect(await verifyDocumentPdf(fixture('tampered'), demoRoots, AT)).toEqual({
      verdict: 'TAMPERED_SIGNATURE',
      reason: 'DIGEST_MISMATCH',
      ...NOTHING_KNOWN,
    });
  });
  it('bytes added after signing', async () => {
    const result = await verifyDocumentPdf(fixture('appended'), demoRoots, AT);
    expect(result).toMatchObject({
      verdict: 'TAMPERED_SIGNATURE',
      reason: 'BYTES_OUTSIDE_SIGNATURE',
    });
  });
  it('anything but hex digits in the gap', async () => {
    const pdf = await signed();
    // The end of the padding of `/Contents`.
    const at = Buffer.from(pdf).toString('latin1').indexOf('00>');
    for (const char of ['x', ' ', '>', '\n']) {
      const changed = Uint8Array.from(pdf);
      changed[at] = char.charCodeAt(0);
      expect(await reasonOf(changed)).toBe('BAD_CONTENTS_GAP');
    }
  });
  it('a gap that is no CMS', async () => {
    const pdf = Buffer.from(await signed());
    const from = pdf.indexOf('<30');
    pdf.write('ffffffff', from + 1, 'latin1');
    expect(await reasonOf(pdf)).toBe('BAD_CMS');
  });
});

describe('TA-11 files without a usable signature', () => {
  it('no signature', async () => {
    expect(await verifyDocumentPdf(fixture('unsigned'), demoRoots, AT)).toEqual({
      verdict: 'UNTRUSTED_OR_UNSIGNED',
      reason: 'NO_SIGNATURE',
      ...NOTHING_KNOWN,
    });
  });
  it('encrypted', async () => {
    const pdf = await drawMarksheet();
    const encrypted = pdf.context.register(pdf.context.obj({ Filter: 'Standard', V: 1 }));
    pdf.context.trailerInfo.Encrypt = encrypted;
    expect(await reasonOf(await pdf.save({ useObjectStreams: false }))).toBe('PDF_ENCRYPTED');
  });
  it('random bytes and an empty file', async () => {
    expect(await reasonOf(crypto.getRandomValues(new Uint8Array(5000)))).toBe('PDF_UNREADABLE');
    expect(await reasonOf(new Uint8Array())).toBe('PDF_UNREADABLE');
  });
  it('SHA-1, another format, two signers, and content inside the CMS', async () => {
    const cases: SignOptions[] = [
      { hash: 'SHA-1' },
      { subFilter: 'adbe.pkcs7.sha1' },
      { signers: 2 },
      { attached: true },
    ];
    for (const options of cases)
      expect([options, await reasonOf(await signed({}, options))]).toEqual([
        options,
        'UNSUPPORTED_SIGNATURE',
      ]);
  });
});

describe('TA-12 signers that are not trusted', () => {
  it('a personal certificate under the same root', async () => {
    expect(await verifyDocumentPdf(fixture('personal-cert'), demoRoots, AT)).toEqual({
      verdict: 'UNTRUSTED_OR_UNSIGNED',
      reason: 'SIGNER_NOT_ALLOWLISTED',
      ...NOTHING_KNOWN,
    });
  });
  it('a self-signed certificate with the name of the board', async () => {
    expect(await verifyDocumentPdf(fixture('lookalike'), demoRoots, AT)).toEqual({
      verdict: 'UNTRUSTED_OR_UNSIGNED',
      reason: 'CHAIN_NOT_TRUSTED',
      ...NOTHING_KNOWN,
    });
  });
  it('a board certificate signed with a personal certificate', async () => {
    const keys = await newKeys();
    const person = await makeCertificate({
      commonName: 'Random Person',
      serial: 9,
      keys,
      issuer: root,
    });
    const forged = await makeCertificate({
      ...BOARD,
      serial: 10,
      keys: await newKeys(),
      issuer: person,
    });
    const pdf = await signed({}, { chain: [person.certificate] }, forged);
    expect(await reasonOf(pdf)).toBe('CHAIN_NOT_TRUSTED');
  });
  it('a real intermediate authority is accepted', async () => {
    const keys = await newKeys();
    const authority = await makeCertificate({
      commonName: 'Sub CA',
      serial: 11,
      keys,
      issuer: root,
      ca: true,
    });
    const signer = await makeCertificate({
      ...BOARD,
      serial: 12,
      keys: await newKeys(),
      issuer: authority,
    });
    expect(await reasonOf(await signed({}, { chain: [authority.certificate] }, signer))).toBe('OK');
    // Without the intermediate certificate there is no chain.
    expect(await reasonOf(await signed({}, {}, signer))).toBe('CHAIN_NOT_TRUSTED');
  });
  it('one field of the name differs', async () => {
    for (const other of [
      { organisation: 'Demo State Board Ltd' },
      { commonName: 'Demo State Board' },
    ]) {
      const keys = await newKeys();
      const signer = await makeCertificate({ ...BOARD, ...other, serial: 13, keys, issuer: root });
      expect(await reasonOf(await signed({}, {}, signer))).toBe('SIGNER_NOT_ALLOWLISTED');
    }
  });
  it('another root than the one of the entry, or another pinned certificate', async () => {
    const pdf = await signed();
    const elsewhere = roots.map((r) => ({ ...r, id: 'other-root' }));
    expect((await verifyDocumentPdf(pdf, elsewhere, AT)).reason).toBe('SIGNER_NOT_ALLOWLISTED');
    const pinned = PDF_SIGNERS.map((s) => ({ ...s, sha256: 'AA:'.repeat(31) + 'AA' }));
    expect((await verifyDocumentPdf(pdf, roots, AT, pinned)).reason).toBe('SIGNER_NOT_ALLOWLISTED');
  });
  it('signed outside the validity of the certificate', async () => {
    const keys = await newKeys();
    const old = await makeCertificate({
      ...BOARD,
      serial: 14,
      keys,
      issuer: root,
      to: '2026-03-01T00:00:00Z',
    });
    const during = { signingTime: new Date('2026-02-01T00:00:00Z') };
    expect(await reasonOf(await signed({}, during, old))).toBe('OK');
    expect(await reasonOf(await signed({}, { signingTime: SIGNED_AT }, old))).toBe(
      'CHAIN_NOT_TRUSTED',
    );
    // A signing time in the future is ignored: today decides.
    const future = { signingTime: new Date('2027-02-01T00:00:00Z') };
    expect(await reasonOf(await signed({}, future, old))).toBe('CHAIN_NOT_TRUSTED');
  });
  it('the demo root is trusted only when it is switched on', async () => {
    const official = loadPdfRoots(read, { trustDemoCa: false });
    expect(official.every((r) => r.evidence === 'OFFICIAL')).toBe(true);
    expect((await verifyDocumentPdf(fixture('good'), official, AT)).reason).toBe(
      'CHAIN_NOT_TRUSTED',
    );
  });
});

describe('TA-21 a signer without its chain, pinned by its certificate (DigiLocker)', () => {
  const NAME = {
    organisation: 'DIGITAL INDIA CORPORATION',
    commonName: 'DS DIGITAL INDIA CORPORATION',
  };
  let authority: Identity;
  let signer: Identity;
  let pinned: PdfSigner[];
  beforeAll(async () => {
    authority = await makeCertificate({
      commonName: 'Sub CA that is not in the file',
      serial: 20,
      keys: await newKeys(),
      ca: true,
    });
    const to = '2027-01-01T00:00:00Z';
    signer = await makeCertificate({
      ...NAME,
      serial: 21,
      keys: await newKeys(),
      issuer: authority,
      to,
    });
    const digilocker = PDF_SIGNERS.find((s) => s.id === 'digilocker')!;
    pinned = [{ ...digilocker, sha256: await fingerprintOf(signer.certificate) } as PdfSigner];
  });

  it('the real entry is pinned to the certificate of the genuine file', () => {
    expect(PDF_SIGNERS.find((s) => s.id === 'digilocker')).toEqual({
      id: 'digilocker',
      label: 'DigiLocker (Digital India Corporation)',
      ...NAME,
      locker: { authority: 'DigiLocker / Digital India Corporation' },
      sha256: '66bd3cc8a352af6210bdfb3f9a7d94b963d3e467327095b26312a8eac7ecce9a',
    });
  });
  it('is official evidence, never a test, and an unknown layout gives only its type', async () => {
    const pdf = await signed({}, {}, signer);
    for (const known of [demoRoots, roots, []])
      expect(await verifyDocumentPdf(pdf, known, AT, pinned)).toEqual({
        verdict: 'CRYPTO_VERIFIED',
        reason: 'OK',
        evidence: 'OFFICIAL',
        signerLabel: 'DigiLocker (Digital India Corporation)',
        vct: VCT.DIGILOCKER_DOCUMENT,
        claims: {
          documentVerified: true,
          documentType: 'Marksheet',
          issuingAuthority: 'DigiLocker / Digital India Corporation',
        },
      });
  });
  it('a changed file is still refused', async () => {
    const pdf = await signed({}, {}, signer);
    const reason = async (file: Uint8Array) =>
      (await verifyDocumentPdf(file, roots, AT, pinned)).reason;
    const changed = Uint8Array.from(pdf);
    changed[300]! ^= 1;
    expect(await reason(changed)).toBe('DIGEST_MISMATCH');
    expect(await reason(append(pdf, '\n%'))).toBe('BYTES_OUTSIDE_SIGNATURE');
  });
  it('the same name on another certificate is refused', async () => {
    const other = await makeCertificate({ ...NAME, serial: 21, keys: await newKeys() });
    const result = await verifyDocumentPdf(await signed({}, {}, other), roots, AT, pinned);
    expect(result).toEqual({
      verdict: 'UNTRUSTED_OR_UNSIGNED',
      reason: 'CHAIN_NOT_TRUSTED',
      ...NOTHING_KNOWN,
    });
  });
  it('signed outside the validity of the certificate', async () => {
    const late = { signingTime: new Date('2027-02-01T00:00:00Z') };
    const pdf = await signed({}, late, signer);
    const at = new Date('2027-03-01T00:00:00Z');
    expect((await verifyDocumentPdf(pdf, roots, at, pinned)).reason).toBe('CHAIN_NOT_TRUSTED');
  });
  it('a demo board with the DigiLocker label is impossible', () => {
    // Only an entry under the demo root can give TEST evidence, and DigiLocker is under CCA India.
    for (const s of PDF_SIGNERS) {
      const demo = s.id === 'demo-board' || s.id === 'demo-locker';
      expect([s.id, s.rootId === 'demo-root']).toEqual([s.id, demo]);
      expect(s.label.includes('DigiLocker') || !!s.locker?.authority.includes('DigiLocker')).toBe(
        !demo,
      );
    }
  });
});

describe('the layout print-out for TA-13', () => {
  it('shows no value', () => {
    const text = 'Name: Asha Example-Rao\nRoll No: 1234567\nResult: PASS\nयह MARKS 091 NINETY ONE';
    expect(maskText(text)).toBe(
      'Name: xxx xxx-xxx\nRoll No: 9999999\nResult: <result>\nxxx MARKS 999 xxx xxx',
    );
  });
});

describe('TA-14 unknown layout', () => {
  it('is authentic but gives no claims', async () => {
    const result = await verify(await signed({ title: ['Demo State Board', 'Certificate'] }));
    expect(result).toEqual({
      verdict: 'CRYPTO_VERIFIED',
      reason: 'LAYOUT_NOT_SUPPORTED',
      evidence: 'TEST',
      signerLabel: 'Demo State Board',
    });
  });
});

describe('TA-15 results', () => {
  it.each([
    [{ result: 'FAIL' }, false, false, 'FAIL'],
    [{ exam: 'Secondary School Certificate (Class X)' }, false, false, 'PASS'],
    [{ exam: 'Bachelor of Science' }, false, true, 'PASS'],
    [{ exam: 'Bachelor of Science', result: 'FAIL' }, false, false, 'FAIL'],
    [{ exam: 'Some course (Class XII)' }, false, false, 'PASS'],
    [{ result: 'WITHHELD' }, false, false, 'OTHER'],
  ])('%o', async (text, passedClass12, graduationVerified, resultStatus) => {
    expect(await claimsOf(text)).toMatchObject({ passedClass12, graduationVerified, resultStatus });
  });
  it('the percentage may be missing', async () => {
    expect(await claimsOf({ percentage: null })).not.toHaveProperty('percentageOrCgpa');
  });
  it('a missing, unclear or repeated field is not guessed', async () => {
    for (const text of [
      { name: '' },
      { year: '25' },
      { year: '1200' },
      { percentage: 'about 80' },
      { extraLines: ['Result: PASS'] },
      { extraLines: ['Name: Somebody Else'] },
    ])
      expect([text, await reasonOf(await signed(text))]).toEqual([text, 'CLAIMS_INCOMPLETE']);
  });
});

describe('TA-16 several signatures', () => {
  it('the last /ByteRange must cover the whole file', async () => {
    const first = Buffer.from(await signed());
    const range = /\/ByteRange \[[^\]]*\]/.exec(first.toString('latin1'))![0];
    // An incremental update that repeats the old range, or points elsewhere.
    for (const extra of [range, `/ByteRange [0 10 20 ${first.length}]`, '/ByteRange [5 10 20 30]'])
      expect(await reasonOf(append(first, `\n9 0 obj <<${extra}>> endobj\n`))).toBe(
        'BYTES_OUTSIDE_SIGNATURE',
      );
  });
  it('a second signature over the whole file decides', async () => {
    const pdf = await drawMarksheet();
    // The older signature: a range that ends early.
    pdf.context.register(pdf.context.obj({ Type: 'Sig', ByteRange: [0, 10, 20, 30] }));
    expect(await reasonOf(await signPdf(pdf, board))).toBe('OK');
  });
});

describe('TA-20 limits', () => {
  it('more than 10 pages or 200,000 characters', async () => {
    const long = await PDFDocument.create();
    const font = await long.embedFont('Helvetica');
    for (let n = 0; n < 3; n++) {
      const page = long.addPage();
      for (let i = 0; i < 80; i++)
        page.drawText('x'.repeat(1000), { x: 10, y: 10 + i * 9, size: 1, font });
    }
    const started = Date.now();
    expect(await reasonOf(await signed({ pages: 11 }))).toBe('LAYOUT_NOT_SUPPORTED');
    expect(await reasonOf(await signPdf(long, board))).toBe('LAYOUT_NOT_SUPPORTED');
    expect(Date.now() - started).toBeLessThan(5000);
    expect(await reasonOf(await signed({ pages: 10 }))).toBe('OK');
  });
});
