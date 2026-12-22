/** Root certificates for signed PDFs (SPEC §5.14.5). */
import { X509Certificate } from 'node:crypto';
import type { Evidence } from '../verdict';
import type { ReadCertificate } from './anchors';
import { CCA_CERTIFICATES } from './cca';
import type { PinnedCertificate } from './uidai';

export interface PdfRoot {
  id: string;
  evidence: Evidence;
  /** DER. */
  raw: Uint8Array;
}

export interface PinnedRoot extends PinnedCertificate {
  id: string;
}

export const DEMO_ROOT_ID = 'demo-root';
export const DEMO_ROOT_FILE = 'demo/demo-root.crt';

/** Throws when a file is missing or differs from its fingerprint, so the server does not start. */
export function loadPdfRoots(
  read: ReadCertificate,
  options: { trustDemoCa: boolean },
  pinned: readonly PinnedRoot[] = CCA_CERTIFICATES,
): PdfRoot[] {
  const roots = pinned.map(({ id, file, sha256 }): PdfRoot => {
    const certificate = new X509Certificate(read(`cca/${file}`));
    if (certificate.fingerprint256 !== sha256.toUpperCase())
      throw new Error(`Certificate ${file} does not match its pinned SHA-256 fingerprint`);
    return { id, evidence: 'OFFICIAL', raw: certificate.raw };
  });
  if (options.trustDemoCa)
    roots.push({
      id: DEMO_ROOT_ID,
      evidence: 'TEST',
      raw: new X509Certificate(read(DEMO_ROOT_FILE)).raw,
    });
  return roots;
}
