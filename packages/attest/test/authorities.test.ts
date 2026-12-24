/**
 * TA-37: the authorities of the store (DV-76). A name proves nothing, only a signature up to a pinned
 * root does. A valid chain is also not enough: the certificate of a person never makes a document genuine.
 */
import { generateKeyPairSync, X509Certificate } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  drawMarksheet,
  importKeys,
  makeCertificate,
  signPdf,
  type Identity,
} from '../scripts/marksheet-pdf';
import { CCA_CERTIFICATES, loadPdfRoots, verifyDocumentPdf, type PdfRoot } from '../src/index';
import { buildChain, parseCertificate } from '../src/marksheet/chain';
import { CCA_STORE } from '../src/trust/cca-store.generated';

const CERTS = resolve(import.meta.dirname, '../certs');
const AT = new Date('2026-12-24T12:00:00Z');
const pinned = loadPdfRoots((path) => readFileSync(resolve(CERTS, path)), { trustDemoCa: false });

let serial = 1;
const make = (input: Partial<Parameters<typeof makeCertificate>[0]> & { commonName: string }) =>
  importKeys(
    generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey.export({
      type: 'pkcs8',
      format: 'der',
    }),
  ).then((keys) => makeCertificate({ keys, serial: serial++, ...input }));
const der = (i: Identity) => new Uint8Array(i.certificate.toSchema().toBER(false));
const CA = { ca: true, keyUsage: 0x06, from: '2022-02-01T00:00:00Z' };
const DIGILOCKER = { organisation: 'DIGITAL INDIA CORPORATION', commonName: 'DS DIC 1' };
const signed = async (who: Identity) =>
  signPdf(await drawMarksheet({ lines: ['A paper'] }), who, {
    signingTime: new Date('2026-06-01T00:00:00Z'),
  });

describe('TA-37 the store', () => {
  it('has the document signer authorities of e-Mudhra, RajComp, CSC and Speed Sign', () => {
    for (const subject of [
      'e-Mudhra Sub CA for Class 2 Document Signer 2022',
      'e-Mudhra Sub CA for Class 3 Document Signer 2022',
      'e-Mudhra Sub CA for Class 3 Organisation 2022',
      'RajCOMP sub-CA for Document Signer 2022',
      'CSC Sub CA for Class 2 Document Signer 2022',
      'CSC Sub CA for Class 3 Document Signer 2022',
      'SpeedSign DSC Sub CA 2022',
    ]) {
      const entry = CCA_STORE.find((c) => c.subject === subject);
      expect([subject, entry?.rootId]).toEqual([subject, 'cca-2022']);
      const chain = buildChain(parseCertificate(Buffer.from(entry!.der, 'base64')), [], pinned, AT);
      expect(chain.root?.id).toBe('cca-2022');
    }
    // A known gap: when the file is found, this line and the README change.
    expect(CCA_STORE.some((c) => /PantaSign Sub/i.test(c.subject))).toBe(false);
  });
  it('holds every file of `certs/authorities`, and none of them is a new root', () => {
    const known = new Set(CCA_STORE.map((c) => c.sha256));
    const folder = resolve(CERTS, 'authorities');
    const files = readdirSync(folder).filter((f) => f.endsWith('.cer'));
    expect(files.length).toBeGreaterThan(30);
    for (const file of files) {
      const { fingerprint256 } = new X509Certificate(readFileSync(resolve(folder, file)));
      expect([file, known.has(fingerprint256.replaceAll(':', '').toLowerCase())]).toEqual([
        file,
        true,
      ]);
      expect(CCA_CERTIFICATES.some((r) => r.sha256 === fingerprint256)).toBe(false);
    }
  });
});

describe('TA-37 a valid name or chain is not enough', () => {
  it('an authority with the same name and another key is refused', async () => {
    // The names of the real chain, with keys of our own, all inside the file.
    const root = await make({ commonName: 'CCA India 2022', ...CA });
    const licensed = await make({ commonName: 'e-Mudhra CA 2022', issuer: root, ...CA });
    const subCa = await make({
      commonName: 'e-Mudhra Sub CA for Class 3 Document Signer 2022',
      issuer: licensed,
      ...CA,
    });
    const signer = await make({ ...DIGILOCKER, issuer: subCa, keyUsage: 0xc0 });
    const pdf = await signPdf(await drawMarksheet({ lines: ['A paper'] }), signer, {
      chain: [subCa, licensed, root].map((i) => i.certificate),
    });
    expect(await verifyDocumentPdf(pdf, pinned, AT)).toMatchObject({
      verdict: 'UNTRUSTED_OR_UNSIGNED',
      reason: 'CHAIN_NOT_TRUSTED',
      signerLabel: null,
    });
  });

  const chainOf = async (subject: string) => {
    const root = await make({ commonName: 'Unit CCA India 2022', ...CA });
    const subCa = await make({ commonName: subject, issuer: root, ...CA });
    const roots: PdfRoot[] = [
      { id: 'cca-2022', evidence: 'OFFICIAL', raw: der(root), intermediates: [der(subCa)] },
    ];
    return { subCa, roots };
  };
  it('the eSign or personal certificate of a person is refused, with any authority', async () => {
    const { subCa, roots } = await chainOf('CSC Sub CA for eSign 2022');
    for (const organisation of ['Personal', 'PERSONAL', undefined]) {
      const person = await make({
        ...(organisation ? { organisation } : {}),
        commonName: 'Example Holder',
        issuer: subCa,
        keyUsage: 0xc0,
        documentSigner: false,
      });
      const result = await verifyDocumentPdf(await signed(person), roots, AT);
      expect(result).toMatchObject({ reason: 'SIGNER_NOT_ALLOWLISTED', signerLabel: null });
      expect(JSON.stringify(result)).not.toContain('Example Holder');
    }
  });

  it('a missing authority is reported with its name and its own address, and nothing else', async () => {
    const { subCa } = await chainOf('PantaSign Sub CA for DSC 2022');
    const other = await chainOf('Another authority');
    const check = async (issuerAddress: string) =>
      verifyDocumentPdf(
        await signed(await make({ ...DIGILOCKER, issuer: subCa, keyUsage: 0xc0, issuerAddress })),
        other.roots,
        AT,
      );
    const missing = {
      verdict: 'UNTRUSTED_OR_UNSIGNED',
      reason: 'CHAIN_NOT_TRUSTED',
      evidence: null,
      signerLabel: null,
      detail: 'PantaSign Sub CA for DSC 2022',
    };
    const address = 'http://example.test/repository/sub-ca-2022.cer';
    expect(await check(address)).toEqual({ ...missing, issuerAddress: address });
    // It is text of an untrusted file: anything but a plain address is left out.
    for (const odd of ['javascript:alert(1)', 'http://example.test/a?name=Example', 'ldap://x/y'])
      expect(await check(odd)).toEqual(missing);
  });
});
