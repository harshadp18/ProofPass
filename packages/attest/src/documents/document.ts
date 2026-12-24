/** What the bridge can read from a document with a verified signature. */
import type { bridgeApi, ClaimsOf, VCTS_BY_KIND } from '@proofpass/core';

export type DocumentVct = (typeof VCTS_BY_KIND.BRIDGE)[number];

/** One credential type with its claims. */
export type ReadDocument = {
  [V in DocumentVct]: {
    vct: V;
    claims: ClaimsOf<V>;
    /** Seconds since epoch: the document itself ends then, so the credential must too. */
    notAfter?: number;
  };
}[DocumentVct];

/** Why a genuine paper is only a "Signed document" (DV-77). Fixed codes, never text of the page. */
export type Incomplete = bridgeApi.Incomplete;

/** `null`: not this kind of document, or a value is missing, unclear or contradictory. */
export type DocumentReader = (lines: readonly string[], at: Date) => ReadDocument | null;
