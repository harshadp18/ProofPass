/** Signature of a Secure QR (SPEC §5.14.2 "Verify"). Runs before any field is parsed. */
import { constants, publicDecrypt, verify } from 'node:crypto';
import type { TrustAnchor } from '../trust/anchors';

/** DER prefix of a SHA-256 `DigestInfo`. */
const SHA256_PREFIX = Buffer.from('3031300d060960864801650304020105000420', 'hex');
const DIGEST_BYTES = 32;

export type SignatureResult =
  { status: 'VALID' | 'TAMPERED'; anchor: TrustAnchor } | { status: 'UNKNOWN_SIGNER' };

/** True when this key made the signature, whatever the signed content was. */
function signedBy(anchor: TrustAnchor, signature: Uint8Array): boolean {
  try {
    const m = publicDecrypt({ key: anchor.key, padding: constants.RSA_PKCS1_PADDING }, signature);
    return (
      m.length === SHA256_PREFIX.length + DIGEST_BYTES &&
      m.subarray(0, SHA256_PREFIX.length).equals(SHA256_PREFIX)
    );
  } catch {
    return false;
  }
}

export function verifySignature(
  body: Uint8Array,
  signature: Uint8Array,
  anchors: readonly TrustAnchor[],
): SignatureResult {
  const anchor = anchors.find((a) => signedBy(a, signature));
  if (!anchor) return { status: 'UNKNOWN_SIGNER' };
  const valid = verify('RSA-SHA256', body, anchor.key, signature);
  return { status: valid ? 'VALID' : 'TAMPERED', anchor };
}
