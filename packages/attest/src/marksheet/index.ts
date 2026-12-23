/** Signed marksheet PDF → verdict and, only for `OK`, the claims (SPEC §5.14.3, §5.14.4). */
import type { Certificate } from 'pkijs';
import { PDF_SIGNERS, type PdfSigner } from '../trust/signers';
import type { PdfRoot } from '../trust/pdf-roots';
import { VERDICT_BY_REASON, type AttestReason, type Evidence, type Verdict } from '../verdict';
import { findRoot, findSigner, isValidAt } from './chain';
import { toMarksheetClaims, type MarksheetClaims } from './claims';
import { checkPdfSignature } from './pdf-signature';
import { demoBoard } from './profiles/demo-board';
import { digilockerHsc } from './profiles/digilocker-hsc';
import type { Profile } from './profiles/profile';
import { extractText } from './text';

export type MarksheetResult =
  | {
      verdict: 'CRYPTO_VERIFIED';
      reason: 'OK';
      evidence: Evidence;
      signerLabel: string;
      claims: MarksheetClaims;
    }
  | {
      verdict: Verdict;
      reason: Exclude<AttestReason, 'OK'>;
      evidence: Evidence | null;
      signerLabel: string | null;
    };

/**
 * A layout is written from a real file only (TA-13). A genuine file with another layout is reported
 * as genuine and gives no credential.
 */
const PROFILES: readonly Profile[] = [demoBoard, digilockerHsc];

export async function verifyMarksheetPdf(
  pdf: Uint8Array,
  roots: readonly PdfRoot[],
  at: Date = new Date(),
  signers: readonly PdfSigner[] = PDF_SIGNERS,
): Promise<MarksheetResult> {
  let evidence: Evidence | null = null;
  let signerLabel: string | null = null;
  const rejected = (reason: Exclude<AttestReason, 'OK'>): MarksheetResult => ({
    verdict: VERDICT_BY_REASON[reason],
    reason,
    evidence,
    signerLabel,
  });

  const signature = await checkPdfSignature(pdf);
  if (!signature.ok) return rejected(signature.reason);
  const { signedData, signer, signingTime } = signature;
  const embedded = (signedData.certificates ?? []).filter(
    (c): c is Certificate => 'tbsView' in c && 'subjectPublicKeyInfo' in c,
  );
  const checkDate = signingTime && signingTime <= at ? signingTime : at;
  const root = await findRoot(signer, embedded, roots, checkDate);
  // The name of an unknown signer can be a person's name: it is not returned.
  const known = await findSigner(signer, root, signers);
  if (!root && !(known && isValidAt(signer, checkDate))) return rejected('CHAIN_NOT_TRUSTED');
  if (!known) return rejected('SIGNER_NOT_ALLOWLISTED');
  // Only a root can be a test root. A pinned certificate without a root is a real one.
  evidence = root?.evidence ?? 'OFFICIAL';
  signerLabel = known.label;

  const text = await extractText(pdf);
  const profile =
    text !== null && PROFILES.find((p) => p.signerIds.includes(known.id) && p.matches(text));
  if (!profile) return rejected('LAYOUT_NOT_SUPPORTED');
  const claims = toMarksheetClaims(profile.extract(text));
  if (!claims) return rejected('CLAIMS_INCOMPLETE');
  return { verdict: 'CRYPTO_VERIFIED', reason: 'OK', evidence, signerLabel, claims };
}
