/** Trust anchors for Aadhaar Secure QR codes (SPEC §5.14.5). */
import { createPublicKey, X509Certificate } from 'node:crypto';
import type { ReadCertificate, TrustAnchor } from './anchors';

export interface PinnedCertificate {
  /** File name in `certs/uidai/`. */
  file: string;
  /** Output of `openssl x509 -noout -fingerprint -sha256`, for example `E0:30:4B:…`. */
  sha256: string;
}

/**
 * Official certificates, downloaded by the team from https://uidai.gov.in/en/data-and-download.
 * The list is empty until those files are in `certs/uidai/`; a real Aadhaar QR then gives
 * `UNKNOWN_SIGNER`. Never remove an old entry: old cards stay in use.
 */
export const UIDAI_CERTIFICATES: readonly PinnedCertificate[] = [];

export const AADHAAR_TEST_KEY = 'demo/aadhaar-test.pub.pem';

/** Throws when a file is missing or differs from its fingerprint, so the server does not start. */
export function loadAadhaarAnchors(
  read: ReadCertificate,
  options: { trustTestKey: boolean },
  pinned: readonly PinnedCertificate[] = UIDAI_CERTIFICATES,
): TrustAnchor[] {
  const anchors = pinned.map(({ file, sha256 }): TrustAnchor => {
    const certificate = new X509Certificate(read(`uidai/${file}`));
    if (certificate.fingerprint256 !== sha256.toUpperCase())
      throw new Error(`Certificate ${file} does not match its pinned SHA-256 fingerprint`);
    return { label: 'UIDAI', evidence: 'OFFICIAL', key: certificate.publicKey };
  });
  if (options.trustTestKey)
    anchors.push({
      label: 'ProofPass test key',
      evidence: 'TEST',
      key: createPublicKey(Buffer.from(read(AADHAAR_TEST_KEY))),
    });
  return anchors;
}
