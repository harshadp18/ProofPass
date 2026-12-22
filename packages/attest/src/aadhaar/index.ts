/** Aadhaar Secure QR → verdict and, only for `OK`, the claims (SPEC §5.14.2). */
import { VERDICT_BY_REASON, type AttestReason, type Evidence, type Verdict } from '../verdict';
import type { TrustAnchor } from '../trust/anchors';
import { toClaims, type AadhaarClaims } from './claims';
import { decodeSecureQr } from './decode';
import { parseFields } from './parse';
import { verifySignature } from './verify';

export type AadhaarResult =
  | {
      verdict: 'CRYPTO_VERIFIED';
      reason: 'OK';
      evidence: Evidence;
      signerLabel: string;
      claims: AadhaarClaims;
    }
  | {
      verdict: Verdict;
      reason: Exclude<AttestReason, 'OK'>;
      evidence: Evidence | null;
      signerLabel: string | null;
    };

const rejected = (reason: Exclude<AttestReason, 'OK'>, anchor?: TrustAnchor): AadhaarResult => ({
  verdict: VERDICT_BY_REASON[reason],
  reason,
  evidence: anchor?.evidence ?? null,
  signerLabel: anchor?.label ?? null,
});

export function verifyAadhaarQr(
  text: string,
  anchors: readonly TrustAnchor[],
  at: Date = new Date(),
): AadhaarResult {
  const decoded = decodeSecureQr(text);
  if (!decoded.ok) return rejected(decoded.reason);
  try {
    const signature = verifySignature(decoded.body, decoded.signature, anchors);
    if (signature.status === 'UNKNOWN_SIGNER') return rejected('UNKNOWN_SIGNER');
    const { anchor } = signature;
    if (signature.status === 'TAMPERED') return rejected('DIGEST_MISMATCH', anchor);
    const fields = parseFields(decoded.body);
    const claims = fields && toClaims(fields, at);
    if (!claims) return rejected('CLAIMS_INCOMPLETE', anchor);
    return {
      verdict: 'CRYPTO_VERIFIED',
      reason: 'OK',
      evidence: anchor.evidence,
      signerLabel: anchor.label,
      claims,
    };
  } finally {
    decoded.bytes.fill(0);
  }
}
