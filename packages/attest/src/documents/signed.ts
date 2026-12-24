/**
 * "Signed document" (DV-69, DV-77): who signed, when, and under which root. For an organisation that we
 * do not know that is all. For a known one it can also say what `clear.ts` found.
 */
import { CLAIM_SCHEMAS, VCT } from '@proofpass/core';
import { indiaDate } from '../dates';
import type { Clear } from './clear';
import type { ReadDocument } from './document';

export interface SignedBy {
  organisation: string;
  /** Common name of the root. */
  trustRoot: string;
  /** Not set when the file has no usable signing time. */
  signedAt: Date | null;
}

/** `clear`: only for a recognised signer that may issue this paper. */
export function signedDocument(by: SignedBy, recognised: boolean, clear?: Clear) {
  const { documentType, holderName, issuingAuthority, documentDate } = clear ?? {};
  const claims = CLAIM_SCHEMAS[VCT.SIGNED_DOCUMENT].parse({
    signedBy: by.organisation,
    issuerRecognised: recognised,
    trustRoot: by.trustRoot,
    ...(by.signedAt ? { signedOn: indiaDate(by.signedAt) } : {}),
    ...(documentType ? { documentType } : {}),
    ...(holderName ? { holderName: holderName.slice(0, 120) } : {}),
    ...(issuingAuthority ? { issuingAuthority: issuingAuthority.slice(0, 160) } : {}),
    ...(documentDate ? { documentDate } : {}),
  });
  return { vct: VCT.SIGNED_DOCUMENT, claims } satisfies ReadDocument;
}
