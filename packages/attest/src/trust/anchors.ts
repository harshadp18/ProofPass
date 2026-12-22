import type { KeyObject } from 'node:crypto';
import type { Evidence } from '../verdict';

/** A key whose signature ProofPass accepts. `evidence` goes into the credential (D-30). */
export interface TrustAnchor {
  label: string;
  evidence: Evidence;
  key: KeyObject;
}

/** Reads a file below `packages/attest/certs/`. The app supplies it: this package reads no files. */
export type ReadCertificate = (path: string) => Uint8Array;
