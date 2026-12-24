/** What the bridge can read from a document with a verified signature. */
import type { ClaimsOf, VCTS_BY_KIND } from '@proofpass/core';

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

/** `null`: not this kind of document, or a value is missing, unclear or contradictory. */
export type DocumentReader = (lines: readonly string[], at: Date) => ReadDocument | null;
