/**
 * Dates and names of the certificate that signed a file, for the screen of the holder and for the list of
 * unknown signers. It decides nothing: `verifyDocumentPdf` checks the chain.
 */
import { indiaDate } from '../dates';
import { isValidAt, issuerNameOf, organisationOf } from '../marksheet/chain';
import { checkPdfSignature } from '../marksheet/pdf-signature';
import { printable } from './printable';

export interface SignerFacts {
  organisation: string | null;
  issuer: string | null;
  /** Calendar days in India. `null`: the file has no usable signing time. */
  signedOn: string | null;
  validFrom: string;
  validTo: string;
  /** At the signing time, or today when there is none. This is what counts, not the day of the check. */
  validWhenSigned: boolean;
  /** Has the certificate ended since then? That changes nothing about the signature. */
  expiredSince: boolean;
}

/** `null` when the signature does not match the file. */
export async function signerFacts(
  pdf: Uint8Array,
  at: Date = new Date(),
): Promise<SignerFacts | null> {
  const signature = await checkPdfSignature(pdf);
  if (!signature.ok) return null;
  const { signer, signingTime } = signature;
  const signedAt = signingTime && signingTime <= at ? signingTime : null;
  const name = (text: string | null) => printable(text ?? '') || null;
  const validWhenSigned = isValidAt(signer, signedAt ?? at);
  return {
    organisation: name(organisationOf(signer)),
    issuer: name(issuerNameOf(signer)),
    signedOn: signedAt && indiaDate(signedAt),
    validFrom: indiaDate(signer.notBefore.value),
    validTo: indiaDate(signer.notAfter.value),
    validWhenSigned,
    expiredSince: validWhenSigned && signer.notAfter.value < at,
  };
}
