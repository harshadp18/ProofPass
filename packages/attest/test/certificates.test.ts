/** TA-06: every certificate file is pinned, and a changed file stops the start of the bridge. */
import { constants, createHash, publicDecrypt, X509Certificate } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { findRoot, parseCertificate } from '../src/marksheet/chain';
import {
  CCA_CERTIFICATES,
  loadAadhaarAnchors,
  loadPdfRoots,
  UIDAI_CERTIFICATES,
  type ReadCertificate,
} from '../src/index';

const CERTS = resolve(import.meta.dirname, '../certs');
const read = (path: string) => readFileSync(resolve(CERTS, path));

describe.each([
  {
    folder: 'uidai',
    pinned: UIDAI_CERTIFICATES,
    count: 7,
    subject: /^O=(UIDAI|UNIQUE IDENTIFICATION AUTHORITY OF INDIA)$/m,
    load: (r: ReadCertificate) => loadAadhaarAnchors(r, { trustTestKey: false }),
  },
  {
    folder: 'cca',
    pinned: CCA_CERTIFICATES,
    count: 4,
    subject: /^CN=CCA India 20\d\d( SPL)?$/m,
    load: (r: ReadCertificate) => loadPdfRoots(r, { trustDemoCa: false }),
  },
])('TA-06 $folder', ({ folder, pinned, count, subject, load }) => {
  it('every file is pinned, loads, and belongs to the authority', () => {
    const files = readdirSync(resolve(CERTS, folder)).filter((f) => f.endsWith('.cer'));
    expect(files.sort()).toEqual(pinned.map((c) => c.file).sort());
    const anchors = load(read);
    expect(anchors).toHaveLength(count);
    expect(anchors.every((a) => a.evidence === 'OFFICIAL')).toBe(true);
    for (const { file } of pinned)
      expect(new X509Certificate(read(`${folder}/${file}`)).subject).toMatch(subject);
  });
  it('another certificate, one changed byte or a missing file stops the start', () => {
    for (const { file } of pinned) {
      const path = `${folder}/${file}`;
      const other = `${folder}/${pinned.find((c) => c.file !== file)!.file}`;
      expect(() => load((p) => read(p === path ? other : p))).toThrow(file);
      const changed = Buffer.from(new X509Certificate(read(path)).raw);
      changed[changed.length - 1]! ^= 1;
      expect(() => load((p) => (p === path ? changed : read(p)))).toThrow(file);
    }
    const missing = () => {
      throw new Error('ENOENT');
    };
    expect(() => load(missing)).toThrow('ENOENT');
  });
});

it('the CCA roots are self-signed authorities', () => {
  for (const { file } of CCA_CERTIFICATES) {
    const root = new X509Certificate(read(`cca/${file}`));
    expect([file, root.ca, root.issuer]).toEqual([file, true, root.subject]);
    // The signature of the root is the last 256 or 512 bytes; it holds the hash of the content.
    const { raw, publicKey } = root;
    const size = publicKey.asymmetricKeyDetails!.modulusLength! / 8;
    const padding = constants.RSA_NO_PADDING;
    const opened = publicDecrypt({ key: publicKey, padding }, raw.subarray(raw.length - size));
    const content = raw.subarray(4, 8 + raw.readUInt16BE(6));
    expect(opened.subarray(-32)).toEqual(createHash('sha256').update(content).digest());
  }
});

describe('the authorities between DigiLocker and CCA India', () => {
  const pinned = CCA_CERTIFICATES.flatMap((c) => c.intermediates ?? []);
  const [subCa, ca] = pinned.map((c) => new X509Certificate(read(`intermediates/${c.file}`)));
  const roots = loadPdfRoots(read, { trustDemoCa: false });

  it('every file is pinned, and a changed file stops the start', () => {
    const files = readdirSync(resolve(CERTS, 'intermediates')).filter((f) => f.endsWith('.cer'));
    expect(files.sort()).toEqual(pinned.map((c) => c.file).sort());
    for (const { file } of pinned) {
      const path = `intermediates/${file}`;
      const changed = Buffer.from(read(path));
      changed[changed.length - 1]! ^= 1;
      expect(() =>
        loadPdfRoots((p) => (p === path ? changed : read(p)), { trustDemoCa: false }),
      ).toThrow(file);
    }
  });
  it('each one is signed by the next, up to the pinned root', () => {
    const root = new X509Certificate(read('cca/CCAIndia2022.cer'));
    expect(subCa!.subject).toMatch(/^CN=ProDigiSign Sub CA DSC 2022$/m);
    expect([subCa!.ca, subCa!.verify(ca!.publicKey), ca!.ca, ca!.verify(root.publicKey)]).toEqual([
      true,
      true,
      true,
      true,
    ]);
  });
  it('the chain check finds CCA India 2022 without a certificate from the file', async () => {
    const at = new Date('2026-12-23T00:00:00Z');
    const signer = parseCertificate(subCa!.raw);
    expect((await findRoot(signer, [], roots, at))?.id).toBe('cca-2022');
    // They are helpers and not roots.
    const without = roots.filter((r) => r.id !== 'cca-2022');
    expect(await findRoot(signer, [], without, at)).toBeNull();
    const alone = roots.map((r) => (r.id === 'cca-2022' ? { ...r, raw: without[0]!.raw } : r));
    expect(await findRoot(signer, [], alone, at)).toBeNull();
  });
});
