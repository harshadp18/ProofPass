/**
 * Organisations whose documents ProofPass reads (SPEC D-29, changed by DV-68). Any person or company in
 * India can buy a certificate under the same root, so a valid chain alone gives no facts.
 *
 * The whole organisation name (`O`) of the certificate must match, so a renewed certificate works.
 * Fill this list only from certificates of genuine files, with what `scripts/inspect-pdf-signer.ts`
 * prints. Never guess a spelling: until then the files of that organisation are "Signed documents".
 */
import type { Certificate } from 'pkijs';
import { isDocumentSigner, organisationOf, subjectSerialOf } from '../marksheet/chain';
import type { Evidence } from '../verdict';

export const DOCUMENT_KINDS = ['CLASS_10', 'CLASS_12', 'DEGREE', 'OTHER'] as const;
export type DocumentKind = (typeof DOCUMENT_KINDS)[number];

export interface PdfSigner {
  id: string;
  /** Shown to the holder. */
  label: string;
  /** `O` of the certificate, as printed there. */
  organisations: readonly string[];
  /** `serialNumber` of the subject. Only when two genuine certificates had the same value. */
  orgSerials?: readonly string[];
  mayIssue: readonly DocumentKind[];
  /** The institution signs with the certificate of an officer, seen in a genuine file. */
  allowOfficerCert?: boolean;
  /** Test signers count only under the test root, and real ones only under a CCA India root. */
  evidence: Evidence;
  /** Name of a document locker, as the issuing authority of its papers (DV-65). */
  authority?: string;
}

export const PDF_SIGNERS: readonly PdfSigner[] = [
  {
    id: 'demo-board',
    label: 'Demo State Board',
    organisations: ['Demo State Board'],
    mayIssue: DOCUMENT_KINDS,
    evidence: 'TEST',
  },
  {
    // Our own test files for the readers of DigiLocker documents. Not DigiLocker, and it says so.
    id: 'demo-locker',
    label: 'ProofPass Test Locker',
    organisations: ['ProofPass Test Locker'],
    mayIssue: DOCUMENT_KINDS,
    evidence: 'TEST',
    authority: 'ProofPass Test Locker',
  },
  {
    // Read from a genuine marksheet of DigiLocker, signed on 14 August 2026. DigiLocker signs for many
    // issuers, so it may issue every kind.
    id: 'digilocker',
    label: 'DigiLocker (Digital India Corporation)',
    organisations: ['DIGITAL INDIA CORPORATION'],
    mayIssue: DOCUMENT_KINDS,
    evidence: 'OFFICIAL',
    authority: 'DigiLocker / Digital India Corporation',
  },
];

/** Upper case and spaces make no difference, nor does punctuation; every letter and digit does. */
export const normaliseName = (name: string): string =>
  name
    .normalize('NFKC')
    .toUpperCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ')
    .trim();

export type SignerLevel =
  /** 1: an institution that we know. */
  | { level: 1; signer: PdfSigner; organisation: string }
  /** 2: an organisation that CCA India's authorities identified, but that we do not know. */
  | { level: 2; organisation: string }
  /** 3: a private person. The name is not passed on. */
  | { level: 3 };

/** Call this only with a certificate whose chain is verified: the name is worth nothing before that. */
export function levelOf(
  certificate: Certificate,
  evidence: Evidence,
  signers: readonly PdfSigner[] = PDF_SIGNERS,
): SignerLevel {
  // Control and direction characters could hide a part of the name on the screen.
  const organisation = (organisationOf(certificate) ?? '')
    .replace(/[\p{C}\s]+/gu, ' ')
    .trim()
    .slice(0, 160);
  const name = normaliseName(organisation);
  if (!name || name === 'PERSONAL') return { level: 3 };
  const serial = subjectSerialOf(certificate);
  const signer = signers.find(
    (s) =>
      s.evidence === evidence &&
      s.organisations.some((o) => normaliseName(o) === name) &&
      (!s.orgSerials || (serial !== null && s.orgSerials.includes(serial))) &&
      (s.allowOfficerCert === true || isDocumentSigner(certificate)),
  );
  return signer ? { level: 1, signer, organisation } : { level: 2, organisation };
}
