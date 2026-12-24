/** Root certificates for signed PDFs (SPEC §5.14.5). */
import { X509Certificate } from 'node:crypto';
import type { Evidence } from '../verdict';
import type { ReadCertificate } from './anchors';
import { CCA_CERTIFICATES } from './cca';
import { CCA_STORE } from './cca-store.generated';
import type { PinnedCertificate } from './uidai';

export interface PdfRoot {
  id: string;
  evidence: Evidence;
  /** DER. */
  raw: Uint8Array;
  /** DER of authorities below this root, for files that leave them out. Not trusted by themselves. */
  intermediates?: readonly Uint8Array[];
}

export interface PinnedRoot extends PinnedCertificate {
  id: string;
  intermediates?: readonly PinnedCertificate[];
}

export const DEMO_ROOT_ID = 'demo-root';
export const DEMO_ROOT_FILE = 'demo/demo-root.crt';
/** Authority of the test files that leave it out. It is loaded only together with the demo root. */
export const DEMO_SUB_CA_FILE = 'demo/demo-sub-ca.crt';

/** Authorities under a root from `scripts/build-cca-store.ts`: in the code, not read from a file. */
const storeOf = (rootId: string): Uint8Array[] =>
  CCA_STORE.filter((c) => c.rootId === rootId).map((c) => Buffer.from(c.der, 'base64'));

/** Throws when a file is missing or differs from its fingerprint, so the server does not start. */
export function loadPdfRoots(
  read: ReadCertificate,
  options: { trustDemoCa: boolean },
  pinned: readonly PinnedRoot[] = CCA_CERTIFICATES,
): PdfRoot[] {
  const load = (folder: string, { file, sha256 }: PinnedCertificate): Uint8Array => {
    const certificate = new X509Certificate(read(`${folder}/${file}`));
    if (certificate.fingerprint256 !== sha256.toUpperCase())
      throw new Error(`Certificate ${file} does not match its pinned SHA-256 fingerprint`);
    return certificate.raw;
  };
  const roots = pinned.map((root): PdfRoot => ({
    id: root.id,
    evidence: 'OFFICIAL',
    raw: load('cca', root),
    intermediates: [
      ...(root.intermediates ?? []).map((c) => load('intermediates', c)),
      ...storeOf(root.id),
    ],
  }));
  if (options.trustDemoCa)
    roots.push({
      id: DEMO_ROOT_ID,
      evidence: 'TEST',
      raw: new X509Certificate(read(DEMO_ROOT_FILE)).raw,
      intermediates: [new X509Certificate(read(DEMO_SUB_CA_FILE)).raw],
    });
  return roots;
}
