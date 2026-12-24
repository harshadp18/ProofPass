/**
 * TA-27 to TA-29: signature formats, chains and signers of real files (DV-68, DV-69). Keys, names and
 * certificates are made here; none belongs to a real board, company or person.
 */
import { createHash, generateKeyPairSync, X509Certificate } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { SEED_POLICIES, VCT, VCTS_BY_KIND } from '@proofpass/core';
import type { Certificate } from 'pkijs';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  append,
  drawMarksheet,
  importKeys,
  makeCertificate,
  replaceText,
  signAgain,
  signPdf,
  type Identity,
  type MarksheetText,
  type SignOptions,
} from '../scripts/marksheet-pdf';
import { loadPdfRoots, PDF_SIGNERS, verifyDocumentPdf, type PdfRoot } from '../src/index';
import { buildChain, isAuthority, isIssuedBy, parseCertificate } from '../src/marksheet/chain';
import { dictionaryAround, pdfDate } from '../src/marksheet/pdf-objects';
import { CCA_CERTIFICATES } from '../src/trust/cca';
import { CCA_STORE } from '../src/trust/cca-store.generated';
import { levelOf, type PdfSigner } from '../src/trust/signers';

const AT = new Date('2026-12-24T12:00:00Z');
const BOARD = { organisation: 'Demo State Board', commonName: 'DS Demo State Board 1' };
const SIGNING = 0xc0;
const CA = 0x06;

const newKeys = () => {
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  return importKeys(privateKey.export({ type: 'pkcs8', format: 'der' }));
};
const der = (c: Certificate) => new Uint8Array(c.toSchema().toBER(false));
type Input = Parameters<typeof makeCertificate>[0];
let serial = 100;
const make = async (input: Partial<Input> & { commonName: string }) =>
  makeCertificate({ keys: await newKeys(), serial: serial++, ...input });
const authority = (commonName: string, issuer?: Identity, more: Partial<Input> = {}) =>
  make({ commonName, issuer, ca: true, keyUsage: CA, ...more });
const signer = (issuer: Identity, more: Partial<Input> = {}) =>
  make({ ...BOARD, issuer, keyUsage: SIGNING, ...more });

let root: Identity;
let ca: Identity;
let subCa: Identity;
let board: Identity;
let roots: PdfRoot[];
beforeAll(async () => {
  root = await authority('Unit root');
  ca = await authority('Unit CA', root);
  subCa = await authority('Unit sub-CA', ca);
  board = await signer(subCa);
  roots = [
    {
      id: 'demo-root',
      evidence: 'TEST',
      raw: der(root.certificate),
      intermediates: [der(subCa.certificate), der(ca.certificate)],
    },
  ];
});
const signed = async (options: SignOptions = {}, who = board, text: MarksheetText = {}) =>
  signPdf(await drawMarksheet(text), who, options);
const verify = (pdf: Uint8Array, known = roots, signers?: readonly PdfSigner[]) =>
  verifyDocumentPdf(pdf, known, AT, signers);
const reasonOf = async (pdf: Uint8Array) => (await verify(pdf)).reason;
const flip = (pdf: Uint8Array, at: number) => {
  const changed = Uint8Array.from(pdf);
  changed[at]! ^= 1;
  return changed;
};
const latin1 = (pdf: Uint8Array) => Buffer.from(pdf).toString('latin1');

const FORMATS: [string, SignOptions][] = [
  ['adbe.pkcs7.detached', {}],
  ['ETSI.CAdES.detached, time only in /M', { subFilter: 'ETSI.CAdES.detached', timeOnlyInM: true }],
  ['adbe.x509.rsa_sha1, /Cert array as hex', { subFilter: 'adbe.x509.rsa_sha1' }],
  [
    'adbe.x509.rsa_sha1, /Cert array with escapes',
    { subFilter: 'adbe.x509.rsa_sha1', certificates: 'literal' },
  ],
  [
    'adbe.x509.rsa_sha1, one /Cert string',
    { subFilter: 'adbe.x509.rsa_sha1', certificates: 'one' },
  ],
  ['adbe.pkcs7.sha1 with SHA-1', { subFilter: 'adbe.pkcs7.sha1', hash: 'SHA-1' }],
  ['adbe.pkcs7.sha1 with SHA-256', { subFilter: 'adbe.pkcs7.sha1' }],
];

describe('TA-27 signature formats', () => {
  it.each(FORMATS)('%s', async (_name, options) => {
    // Only the certificate of the signer is in the file; the others come from the store.
    const pdf = await signed(options);
    expect(await verify(pdf)).toMatchObject({
      reason: 'OK',
      evidence: 'TEST',
      vct: VCT.MARKSHEET,
      claims: { passedClass12: true, studentName: 'Demo Holder Two' },
    });

    const text = latin1(pdf);
    const contents = text.indexOf('/Contents <30') + '/Contents <'.length;
    const start = text.indexOf('/Contents <0') + '/Contents <'.length;
    const value = Math.max(contents, start);
    for (const at of [300, pdf.length - 20]) expect(await reasonOf(flip(pdf, at))).not.toBe('OK');
    // One digit of the page, and one of the signature value.
    expect(await reasonOf(replaceText(pdf, '(Signature1)', '(Signature2)'))).toBe(
      'DIGEST_MISMATCH',
    );
    const digit = Uint8Array.from(pdf);
    digit[value + 60] = digit[value + 60] === 0x31 ? 0x32 : 0x31;
    expect(await reasonOf(digit)).not.toBe('OK');
    expect(await reasonOf(append(pdf, '\n%'))).toBe('BYTES_OUTSIDE_SIGNATURE');
  });
  it('SHA-1 stays refused in the modern format, which names the format', async () => {
    expect(await verify(await signed({ hash: 'SHA-1' }))).toEqual({
      verdict: 'UNTRUSTED_OR_UNSIGNED',
      reason: 'UNSUPPORTED_SIGNATURE',
      evidence: null,
      signerLabel: null,
      detail: 'adbe.pkcs7.detached (SHA-1)',
    });
    expect(await verify(await signed({ subFilter: 'ETSI.RFC3161' }))).toMatchObject({
      reason: 'UNSUPPORTED_SIGNATURE',
      detail: 'ETSI.RFC3161',
    });
  });
  it('the certificates of the old format are part of the signed bytes', async () => {
    const pdf = await signed({ subFilter: 'adbe.x509.rsa_sha1' });
    const other = await signer(subCa);
    const hex = (i: Identity) => Buffer.from(der(i.certificate)).toString('hex');
    const swapped = latin1(pdf).replace(hex(board), hex(other).padEnd(hex(board).length, '0'));
    expect(await reasonOf(Buffer.from(swapped, 'latin1'))).not.toBe('OK');
  });
  it('white space after the end is no change; anything else is', async () => {
    const pdf = await signed();
    expect(await reasonOf(append(pdf, '\r\n \0'))).toBe('OK');
    for (const extra of [' x', '\n%', '\n%%EOF'])
      expect(await reasonOf(append(pdf, extra))).toBe('BYTES_OUTSIDE_SIGNATURE');
  });
  it('the gap must be the signature of the same dictionary', async () => {
    const pdf = latin1(await signed());
    const renamed = pdf.replace('/Contents <30', '/Contentz <30');
    expect(await reasonOf(Buffer.from(renamed, 'latin1'))).toBe('BAD_CONTENTS_GAP');
  });
});

describe('TA-27 the dictionary of a signature', () => {
  const file = (body: string) => `%PDF-1.4\n1 0 obj\n${body}\nendobj`;
  const parse = (body: string) => dictionaryAround(file(body), file(body).indexOf('/ByteRange'))!;
  it('strings with escapes, nested brackets and the words of other objects', () => {
    const { entries } = parse(
      '<</A (x\\(y\\051\\n(z)\\\\ endobj 2 0 obj <<\\\r\n) /B <4 1 4> /P 12 0 R /ByteRange [0 1 2 3] % >>\n>>',
    );
    const text = (key: string) => {
      const value = entries.get(key);
      return value?.type === 'string' ? value.bytes.toString('latin1') : null;
    };
    expect(text('A')).toBe('x(y)\n(z)\\ endobj 2 0 obj <<');
    expect(text('B')).toBe('A@');
  });
  it('the innermost dictionary counts, and a broken or unclear one gives nothing', () => {
    expect(parse('<</V <</SubFilter /x /ByteRange [0 1 2 3]>> >>').entries.has('SubFilter')).toBe(
      true,
    );
    for (const body of [
      '<</ByteRange [0 1 2 3]',
      '<</M (a) /M (b) /ByteRange [0 1 2 3]>>',
      `${'['.repeat(50)}<</ByteRange [0 1 2 3]>>`,
    ])
      expect(parse(body)).toBeNull();
  });
  it('dates', () => {
    const at = (text: string) =>
      pdfDate({ type: 'string', bytes: Buffer.from(text), hex: false, from: 0, to: 0 });
    expect(at("D:20260601113000+05'30'")?.toISOString()).toBe('2026-06-01T06:00:00.000Z');
    expect(at('D:20260601060000Z')?.toISOString()).toBe('2026-06-01T06:00:00.000Z');
    expect([at('yesterday'), at('D:20261332000000Z'), pdfDate(undefined)]).toEqual([
      null,
      null,
      null,
    ]);
  });
});

describe('TA-28 the chain', () => {
  it('of two authorities with one name, only the right one counts', async () => {
    const twin = await authority('Unit sub-CA', ca);
    const both = roots.map((r) => ({
      ...r,
      intermediates: [der(twin.certificate), ...r.intermediates!],
    }));
    expect((await verify(await signed(), both)).reason).toBe('OK');
    const wrong = roots.map((r) => ({
      ...r,
      intermediates: [der(twin.certificate), der(ca.certificate)],
    }));
    expect(await verify(await signed(), wrong)).toMatchObject({
      reason: 'CHAIN_NOT_TRUSTED',
      detail: 'Unit sub-CA',
    });
  });
  it('a certificate that is expired today, but was valid when it signed', async () => {
    const old = await signer(subCa, { to: '2026-07-01T00:00:00Z' });
    for (const [, options] of FORMATS)
      expect(await reasonOf(await signed(options, old))).toBe('OK');
    for (const [, options] of FORMATS)
      expect(
        await reasonOf(
          await signed({ ...options, signingTime: new Date('2026-08-01T00:00:00Z') }, old),
        ),
      ).toBe('CHAIN_NOT_TRUSTED');
  });
  it('an authority must be valid at that time too, and be signed with SHA-256', async () => {
    const past = await authority('Past CA', root, { to: '2026-02-01T00:00:00Z' });
    const weak = await authority('Weak CA', root, { hash: 'SHA-1' });
    for (const issuer of [past, weak])
      expect(
        await reasonOf(await signed({ chain: [issuer.certificate] }, await signer(issuer))),
      ).toBe('CHAIN_NOT_TRUSTED');
  });
  it('a certificate that may not sign documents, or an issuer that may not issue', async () => {
    const encryption = await signer(subCa, { keyUsage: 0x20 });
    expect(await reasonOf(await signed({}, encryption))).toBe('CHAIN_NOT_TRUSTED');
    const noCertSign = await authority('No cert sign', root, { keyUsage: SIGNING });
    const below = await signer(noCertSign);
    expect(await reasonOf(await signed({ chain: [noCertSign.certificate] }, below))).toBe(
      'CHAIN_NOT_TRUSTED',
    );
  });
  it('has at most five steps, and a circle ends', async () => {
    const steps: Identity[] = [root];
    for (let i = 1; i <= 5; i++) steps.push(await authority(`Step ${i}`, steps.at(-1)));
    const known = [{ ...roots[0]!, intermediates: steps.slice(1).map((s) => der(s.certificate)) }];
    const from = async (n: number) =>
      buildChain((await signer(steps[n]!)).certificate, [], known, AT).root?.id ?? null;
    expect([await from(4), await from(5)]).toEqual(['demo-root', null]);

    const a = await authority('Circle A', ca);
    const b = await authority('Circle B', a);
    const back = await authority('Circle A', b, { keys: a.keys });
    const circle = [{ ...roots[0]!, intermediates: [b, back].map((s) => der(s.certificate)) }];
    expect(buildChain((await signer(b)).certificate, [], circle, AT).root).toBeNull();
  });
  it('every authority of the store leads to a pinned root, and none is a stranger', () => {
    const pinned = loadPdfRoots(
      (path) => readFileSync(resolve(import.meta.dirname, '../certs', path)),
      { trustDemoCa: false },
    );
    expect(CCA_STORE.length).toBeGreaterThan(70);
    expect(new Set(CCA_STORE.map((c) => c.sha256)).size).toBe(CCA_STORE.length);
    const aboveOf = new Map(
      pinned.map((r) => [r.id, [r.raw, ...r.intermediates!].map((raw) => parseCertificate(raw))]),
    );
    for (const entry of CCA_STORE) {
      const raw = Buffer.from(entry.der, 'base64');
      const certificate = parseCertificate(raw);
      expect(createHash('sha256').update(raw).digest('hex')).toBe(entry.sha256);
      expect(new X509Certificate(raw).subject).toContain(entry.subject);
      expect(entry.subject).not.toMatch(/emsign/i);
      expect([entry.subject, isAuthority(certificate)]).toEqual([entry.subject, true]);
      const above = aboveOf.get(entry.rootId)!;
      expect([entry.subject, above.some((c) => isIssuedBy(certificate, c))]).toEqual([
        entry.subject,
        true,
      ]);
      // At a moment when it was valid itself.
      const at = new Date(Date.parse(entry.from) + 30 * 86_400_000);
      expect([entry.subject, buildChain(certificate, [], pinned, at).root?.id]).toEqual([
        entry.subject,
        entry.rootId,
      ]);
    }
    expect(CCA_CERTIFICATES).toHaveLength(4);
  });
});

describe('TA-29 who signed', () => {
  const anySignedDocument = { reason: 'OK', vct: VCT.SIGNED_DOCUMENT };
  it('a renewed certificate of the same organisation is recognised', async () => {
    for (const organisation of ['Demo State Board', 'DEMO STATE BOARD', ' Demo  State-Board. ']) {
      const renewed = await signer(subCa, { organisation, commonName: 'DS Demo State Board 9' });
      expect(await verify(await signed({}, renewed))).toMatchObject({ vct: VCT.MARKSHEET });
    }
  });
  it('a private person is refused, whatever else the certificate says', async () => {
    for (const organisation of ['Personal', 'PERSONAL', ' personal. ', undefined, ' ']) {
      const person = await signer(subCa, { organisation, commonName: 'Demo State Board' });
      expect(await verify(await signed({}, person))).toEqual({
        verdict: 'UNTRUSTED_OR_UNSIGNED',
        reason: 'SIGNER_NOT_ALLOWLISTED',
        evidence: null,
        signerLabel: null,
      });
    }
  });
  it('another company gives its name and date, and no fact of a perfect marksheet', async () => {
    const company = await signer(subCa, {
      organisation: 'Example Trading Company',
      commonName: 'DS Example Trading Company 1',
    });
    for (const [, options] of FORMATS) {
      const result = await verify(await signed(options, company));
      expect(result).toEqual({
        verdict: 'CRYPTO_VERIFIED',
        reason: 'OK',
        evidence: 'TEST',
        signerLabel: 'Example Trading Company',
        vct: VCT.SIGNED_DOCUMENT,
        claims: {
          signedBy: 'Example Trading Company',
          issuerRecognised: false,
          trustRoot: 'Unit root',
          signedOn: '2026-06-01',
        },
      });
    }
  });
  it('only its own policy can be answered with a signed document', () => {
    expect(VCTS_BY_KIND.BRIDGE).toContain(VCT.SIGNED_DOCUMENT);
    expect(SEED_POLICIES.length).toBeGreaterThan(0);
    for (const policy of SEED_POLICIES)
      expect([policy.id, policy.vcts.includes(VCT.SIGNED_DOCUMENT)]).toEqual([
        policy.id,
        policy.id === 'signed-document-check',
      ]);
    // It shows whether ProofPass knows the signer, and never the name on the document.
    const own = SEED_POLICIES.find((p) => p.id === 'signed-document-check')!;
    expect(own.vcts).toEqual([VCT.SIGNED_DOCUMENT]);
    expect(own.requiredClaims).toEqual(['signedBy', 'issuerRecognised']);
    expect(own.optionalClaims).toContain('documentType');
    expect(own.forbiddenClaims).toEqual(['holderName']);
  });
  it('the name of a board on the certificate of an officer is not enough', async () => {
    const officer = await signer(subCa, { documentSigner: false });
    expect(await verify(await signed({}, officer))).toMatchObject({
      ...anySignedDocument,
      claims: { issuerRecognised: false },
    });
    const allowed = PDF_SIGNERS.map((s) => ({ ...s, allowOfficerCert: true }));
    expect((await verify(await signed({}, officer), roots, allowed)).verdict).toBe(
      'CRYPTO_VERIFIED',
    );
    expect(await verify(await signed({}, officer), roots, allowed)).toMatchObject({
      vct: VCT.MARKSHEET,
    });
  });
  it('the number of the organisation counts when the entry has one', async () => {
    const entries = PDF_SIGNERS.map((s) => ({ ...s, orgSerials: ['ab12'] }));
    const level = (c: Identity) => levelOf(c.certificate, 'TEST', entries).level;
    expect(level(await signer(subCa, { orgSerial: 'ab12' }))).toBe(1);
    expect(level(await signer(subCa, { orgSerial: 'ff00' }))).toBe(2);
    expect(level(board)).toBe(2);
  });
  it('an institution gives facts only for the papers that it issues', async () => {
    const schoolOnly = PDF_SIGNERS.map((s) => ({
      ...s,
      mayIssue: ['CLASS_10', 'CLASS_12'] as const,
    }));
    const degree = await signed({}, board, { exam: 'Bachelor of Science' });
    expect(await verify(degree, roots, schoolOnly)).toEqual({
      verdict: 'CRYPTO_VERIFIED',
      reason: 'OK',
      evidence: 'TEST',
      signerLabel: 'Demo State Board',
      vct: VCT.SIGNED_DOCUMENT,
      claims: {
        signedBy: 'Demo State Board',
        issuerRecognised: true,
        trustRoot: 'Unit root',
        signedOn: '2026-06-01',
      },
    });
    expect(await verify(await signed(), roots, schoolOnly)).toMatchObject({ vct: VCT.MARKSHEET });
  });
  it('a genuine file with an update that somebody else signed is never that of the board', async () => {
    const genuine = await signed();
    const company = await signer(subCa, { organisation: 'Example Trading Company' });
    const person = await signer(subCa, { organisation: undefined });
    const stranger = await make({ ...BOARD });
    expect(await verify(await signAgain(genuine, company))).toMatchObject({
      ...anySignedDocument,
      claims: { signedBy: 'Example Trading Company', issuerRecognised: false },
    });
    expect(await reasonOf(await signAgain(genuine, person))).toBe('SIGNER_NOT_ALLOWLISTED');
    expect(await reasonOf(await signAgain(genuine, stranger))).toBe('CHAIN_NOT_TRUSTED');
    // The board itself may sign twice.
    expect(await verify(await signAgain(genuine, board))).toMatchObject({ vct: VCT.MARKSHEET });
  });
  it('a file signed for UIDAI is sent to the Aadhaar tab', async () => {
    const uidai = await signer(subCa, {
      organisation: 'Unique Identification Authority of India',
    });
    expect((await verify(await signed({}, uidai))).reason).toBe('AADHAAR_PDF');
  });
  it('names from a file are short plain text', async () => {
    const strange = `Example \u202ECompany\n${'x'.repeat(300)}`;
    const result = await verify(await signed({}, await signer(subCa, { organisation: strange })));
    expect(result.signerLabel).toMatch(/^Example Company x+$/);
    expect(result.signerLabel).toHaveLength(160);
    const lost = await authority(strange);
    const chain = await verify(await signed({}, await signer(lost)));
    expect('detail' in chain && chain.detail).toBe(result.signerLabel);
  });
});
