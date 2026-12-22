/**
 * Signers whose documents become credentials (SPEC D-29). Any person can buy a certificate under the
 * same root, so a valid chain is not enough: organisation and common name must match exactly.
 *
 * Add a real board only from a genuine file, with the values that `scripts/inspect-pdf-signer.ts`
 * prints (TA-13). Never guess them.
 */
import { DEMO_ROOT_ID } from './pdf-roots';

export interface PdfSigner {
  id: string;
  /** Shown to the holder. */
  label: string;
  organisation: string;
  commonName: string;
  rootId: string;
  /** Pins one certificate, when the name alone is not enough. */
  sha256?: string;
}

export const PDF_SIGNERS: readonly PdfSigner[] = [
  {
    id: 'demo-board',
    label: 'Demo State Board',
    organisation: 'Demo State Board',
    commonName: 'Demo State Board Document Signer',
    rootId: DEMO_ROOT_ID,
  },
];
