/**
 * "Signed document" (DV-69): who signed, when, and under which root. For an organisation that we do
 * not know that is all. For a known one whose page we cannot read in full it can also name the holder
 * and the kind of paper, each only with one clear match.
 */
import { CLAIM_SCHEMAS, VCT } from '@proofpass/core';
import { indiaDate } from '../dates';
import type { ReadDocument } from './document';
import { typeOf } from './generic';
import { certified, names, one, valuesOf } from './lines';

const NAME =
  "(?:full )?name(?: of(?: the)? (?:candidate|student|examinee|graduate|learner|holder))?|(?:candidate|student|learner|holder)(?:['’]?s)?(?: full)? name";

export interface SignedBy {
  organisation: string;
  /** Common name of the root. */
  trustRoot: string;
  /** Not set when the file has no usable signing time. */
  signedAt: Date | null;
}

/** `lines`: only for a recognised signer that may issue this paper; `null` otherwise. */
export function signedDocument(by: SignedBy, recognised: boolean, lines: readonly string[] | null) {
  const type = lines && typeOf(lines);
  const holderName =
    lines &&
    one([...names(valuesOf(lines, NAME)), ...certified(lines)].map((n) => n.slice(0, 120)));
  const claims = CLAIM_SCHEMAS[VCT.SIGNED_DOCUMENT].parse({
    signedBy: by.organisation,
    issuerRecognised: recognised,
    trustRoot: by.trustRoot,
    ...(by.signedAt ? { signedOn: indiaDate(by.signedAt) } : {}),
    ...(type && type !== 'Other document' ? { documentType: type } : {}),
    ...(holderName ? { holderName } : {}),
  });
  return { vct: VCT.SIGNED_DOCUMENT, claims } satisfies ReadDocument;
}
