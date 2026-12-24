/**
 * TA-41 to TA-43: files that came through a messenger or another program (DV-78), and the name that the
 * wallet shows before it sends anything. Every person is invented.
 */
import { generateKeyPairSync } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { deflateSync } from 'node:zlib';
import { PDFDocument } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import {
  buildBody,
  buildText,
  signBody,
  tamper,
  toText,
  type Person,
} from '../scripts/aadhaar-payload';
import { append, replaceText } from '../scripts/marksheet-pdf';
import { signQr } from '../scripts/marksheet-qr';
import { nameInClaims, nameInSecureQr, nameInSignedQr, nameOnPage } from '../src/browser';
import { isPdf, loadPdfRoots, verifyDocumentPdf } from '../src/index';
import { readPages } from '../src/marksheet/text';

const read = (path: string) => readFileSync(resolve(import.meta.dirname, '../certs', path));
const demo = (name: string) =>
  new Uint8Array(
    readFileSync(resolve(import.meta.dirname, '../../../apps/platform/public/demo', `${name}.pdf`)),
  );
const roots = loadPdfRoots(read, { trustDemoCa: true });
const AT = new Date('2026-12-24T12:00:00Z');
const reasonOf = async (pdf: Uint8Array) => (await verifyDocumentPdf(pdf, roots, AT)).reason;
const bytes = (text: string) => Uint8Array.from(text, (c) => c.charCodeAt(0));

describe('TA-41 a PDF is known by its content', () => {
  it('has its header in the first 1,024 bytes', () => {
    expect(isPdf(demo('marksheet-good'))).toBe(true);
    expect(isPdf(bytes(`${'\n'.repeat(1019)}%PDF-1.7`))).toBe(true);
    expect(isPdf(bytes(`${'\n'.repeat(1020)}%PDF-1.7`))).toBe(false);
    expect(isPdf(bytes(''))).toBe(false);
  });
  it('a picture that holds the same letters is none', () => {
    for (const start of ['GIF89a', '\x89PNG\r\n', '\xff\xd8\xff\xe0', 'RIFF\0\0\0\0WEBP', 'II*\0'])
      expect(isPdf(bytes(`${start} %PDF-1.7`))).toBe(false);
  });
});

describe('TA-42 a file that was saved again', () => {
  it.each(['marksheet-good', 'locker-degree', 'marksheet-rsa-sha1'])(
    '%s is called changed, and not unsigned',
    async (name) => {
      expect(await reasonOf(demo(name))).toBe('OK');
      for (const useObjectStreams of [true, false]) {
        const again = await PDFDocument.load(demo(name), { updateMetadata: false });
        const saved = await again.save({ useObjectStreams });
        expect(['BAD_CONTENTS_GAP', 'BYTES_OUTSIDE_SIGNATURE', 'DIGEST_MISMATCH']).toContain(
          await reasonOf(saved),
        );
      }
    },
  );
  it('a file without a signature stays unsigned, also with packed objects', async () => {
    expect(await reasonOf(demo('marksheet-unsigned'))).toBe('NO_SIGNATURE');
    const again = await PDFDocument.load(demo('marksheet-unsigned'));
    expect(await reasonOf(await again.save({ useObjectStreams: true }))).toBe('NO_SIGNATURE');
  });
  it('packed objects never make a file genuine, and a large or broken one ends quietly', async () => {
    const stream = (data: Buffer, end = '\nendstream') =>
      new Uint8Array(
        Buffer.concat([
          Buffer.from('%PDF-1.7\n1 0 obj\n<< /Type /ObjStm >>\nstream\n'),
          data,
          Buffer.from(`${end}\nendobj\n%%EOF`),
        ]),
      );
    expect(await reasonOf(stream(deflateSync('<< /ByteRange [0 1 2 3] >>')))).toBe(
      'BAD_CONTENTS_GAP',
    );
    expect(await reasonOf(stream(deflateSync(Buffer.alloc(8_000_000))))).toBe('NO_SIGNATURE');
    expect(await reasonOf(stream(Buffer.from('not packed')))).toBe('NO_SIGNATURE');
    expect(await reasonOf(stream(deflateSync('x'), ''))).toBe('NO_SIGNATURE');
  });
  it('bytes in front of the file or behind it are refused', async () => {
    const good = demo('marksheet-good');
    expect(await reasonOf(append(good, 'x'))).toBe('BYTES_OUTSIDE_SIGNATURE');
    const moved = new Uint8Array(good.length + 1);
    moved.set(good, 1);
    moved[0] = 0x0a;
    expect(isPdf(moved)).toBe(true);
    expect(await reasonOf(moved)).not.toBe('OK');
  });
});

describe('TA-43 the name for "Is this your document?"', () => {
  const nameOf = async (name: string) => {
    const page = await readPages(demo(name));
    return page && nameOnPage(page, AT);
  };
  it('is read from every kind of page, and never guessed', async () => {
    expect(await nameOf('marksheet-good')).toBe('Demo Holder Two');
    expect(await nameOf('locker-degree')).toMatch(/^Demo Holder One$/i);
    expect(await nameOf('locker-licence-locker')).toMatch(/^Demo Holder One$/i);
    // Expired: no licence credential, but still the name of a person.
    expect(await nameOf('locker-licence-expired')).toMatch(/^Demo Holder One$/i);
    expect(nameOnPage({ raw: '', rows: [] }, AT)).toBeNull();
  });
  it('comes from the claims that have one', () => {
    expect(nameInClaims({ name: 'A' })).toBe('A');
    expect(nameInClaims({ studentName: 'B' })).toBe('B');
    expect(nameInClaims({ holderName: ' C  D ' })).toBe('C D');
    expect(nameInClaims({ signedBy: 'E', documentType: 'F' })).toBeNull();
  });
  it('comes from a signed QR code of a marksheet', () => {
    const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
    expect(nameInSignedQr(signQr({ name: 'Zoë Example' }, privateKey, 'k'))).toBe('Zoë Example');
    expect(nameInSignedQr(signQr({ exam: 'x' }, privateKey, 'k'))).toBeNull();
    for (const code of ['', 'https://example.org/x', 'a.b.c'])
      expect(nameInSignedQr(code)).toBeNull();
  });
  it('comes from an Aadhaar QR code of every version', async () => {
    const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
    const person: Person = {
      name: 'Zoë  Example ',
      dob: '15-08-2001',
      gender: 'F',
      state: 'Uttar Pradesh',
    };
    for (const marker of ['V1', 'V2', 'V5', 'V10'] as const)
      expect(await nameInSecureQr(buildText(person, privateKey, marker))).toBe('Zoë Example');
    const body = buildBody(person);
    const signed = Buffer.concat([body, signBody(body, privateKey)]);
    expect(await nameInSecureQr(toText(signed, 'zlib'))).toBe('Zoë Example');
    // Not checked here: a changed code has its changed name, and the bridge refuses it.
    expect(await nameInSecureQr(toText(tamper(signed, 'Zoë', 'Zoé')))).toBe('Zoé Example');
    for (const code of ['', '123', '9'.repeat(600), 'x'.repeat(600)])
      expect(await nameInSecureQr(code)).toBeNull();
  });
});
