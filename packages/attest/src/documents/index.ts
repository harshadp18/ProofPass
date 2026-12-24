/**
 * Signed PDF → verdict and, only for `OK`, one document with its claims (SPEC §5.14.3, §5.14.4, DV-65).
 * The signature is checked first and in full; what the document says is read only after that.
 */
import { VCT } from '@proofpass/core';
import type { Certificate } from 'pkijs';
import { PDF_SIGNERS, type PdfSigner } from '../trust/signers';
import type { PdfRoot } from '../trust/pdf-roots';
import { VERDICT_BY_REASON, type AttestReason, type Evidence, type Verdict } from '../verdict';
import { findRoot, findSigner, isValidAt } from '../marksheet/chain';
import { toMarksheetClaims } from '../marksheet/claims';
import { checkPdfSignature } from '../marksheet/pdf-signature';
import { demoBoard } from '../marksheet/profiles/demo-board';
import { digilockerHsc } from '../marksheet/profiles/digilocker-hsc';
import type { Profile } from '../marksheet/profiles/profile';
import { extractText } from '../marksheet/text';
import { readAadhaar } from './aadhaar';
import { readDegree } from './degree';
import type { DocumentReader, ReadDocument } from './document';
import { genericDocument } from './generic';
import { readLicence } from './licence';
import { linesOf } from './lines';
import { readMarksheet } from './marksheet';

export type DocumentResult =
  | ({
      verdict: 'CRYPTO_VERIFIED';
      reason: 'OK';
      evidence: Evidence;
      signerLabel: string;
    } & ReadDocument)
  | {
      verdict: Verdict;
      reason: Exclude<AttestReason, 'OK'>;
      evidence: Evidence | null;
      signerLabel: string | null;
    };

/** The exact layouts, written from a real file (TA-13) or from our own test files. */
const PROFILES: readonly Profile[] = [demoBoard, digilockerHsc];
/** For every other layout of a document locker. The first one that finds all its values is used. */
const READERS: readonly DocumentReader[] = [readAadhaar, readLicence, readDegree, readMarksheet];

function readLocker(text: string | null, authority: string, at: Date): ReadDocument {
  const lines = linesOf(text ?? '');
  for (const read of READERS) {
    const document = read(lines, at);
    if (document) return document;
  }
  // Genuine, but not a layout that we can read in full. Nothing is guessed from it.
  return genericDocument(lines, authority);
}

export async function verifyDocumentPdf(
  pdf: Uint8Array,
  roots: readonly PdfRoot[],
  at: Date = new Date(),
  signers: readonly PdfSigner[] = PDF_SIGNERS,
): Promise<DocumentResult> {
  let evidence: Evidence | null = null;
  let signerLabel: string | null = null;
  const rejected = (reason: Exclude<AttestReason, 'OK'>): DocumentResult => ({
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
  const claims = profile ? toMarksheetClaims(profile.extract(text!)) : null;
  const document: ReadDocument | null = claims
    ? { vct: VCT.MARKSHEET, claims }
    : known.locker
      ? readLocker(text, known.locker.authority, at)
      : null;
  if (!document) return rejected(profile ? 'CLAIMS_INCOMPLETE' : 'LAYOUT_NOT_SUPPORTED');
  return { verdict: 'CRYPTO_VERIFIED', reason: 'OK', evidence, signerLabel, ...document };
}
