/**
 * Signers whose documents become credentials (SPEC D-29). Any person can buy a certificate under the
 * same root, so a valid chain is not enough: organisation and common name must match exactly.
 *
 * Add a real board only from a genuine file, with the values that `scripts/inspect-pdf-signer.ts`
 * prints (TA-13). Never guess them.
 *
 * A file that leaves out the certificates between the signer and the CCA root has no chain to check.
 * Then the entry has no `rootId` and pins the one certificate by its SHA-256 instead (DV-50).
 */
import { DEMO_ROOT_ID } from './pdf-roots';

export type PdfSigner = {
  id: string;
  /** Shown to the holder. */
  label: string;
  organisation: string;
  commonName: string;
  /** Set for a document locker: it signs every kind of document, not only marksheets (DV-65). */
  locker?: { authority: string };
} & (
  | {
      rootId: string;
      /** Pins one certificate, when the name alone is not enough. */
      sha256?: string;
      /** Common name of the authority that must have issued the signer's certificate. */
      issuerCommonName?: string;
    }
  | { rootId?: undefined; sha256: string }
);

const DIGILOCKER = {
  id: 'digilocker',
  label: 'DigiLocker (Digital India Corporation)',
  organisation: 'DIGITAL INDIA CORPORATION',
  commonName: 'DS DIGITAL INDIA CORPORATION',
  locker: { authority: 'DigiLocker / Digital India Corporation' },
};

export const PDF_SIGNERS: readonly PdfSigner[] = [
  {
    id: 'demo-board',
    label: 'Demo State Board',
    organisation: 'Demo State Board',
    commonName: 'Demo State Board Document Signer',
    rootId: DEMO_ROOT_ID,
  },
  {
    // Our own test files for the readers of DigiLocker documents. Not DigiLocker, and it says so.
    id: 'demo-locker',
    label: 'ProofPass Test Locker',
    organisation: 'ProofPass Test Locker',
    commonName: 'ProofPass Test Locker Document Signer',
    rootId: DEMO_ROOT_ID,
    locker: { authority: 'ProofPass Test Locker' },
  },
  {
    // From a genuine marksheet of DigiLocker signed on 14 August 2026; it holds only this certificate.
    ...DIGILOCKER,
    sha256: '66bd3cc8a352af6210bdfb3f9a7d94b963d3e467327095b26312a8eac7ecce9a',
  },
  {
    // DigiLocker renews its certificate. An earlier or later one must have the same names, come from
    // the same authority, and have a complete chain to CCA India 2022 (`certs/intermediates`).
    ...DIGILOCKER,
    rootId: 'cca-2022',
    issuerCommonName: 'ProDigiSign Sub CA DSC 2022',
  },
];
