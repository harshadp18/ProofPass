/**
 * Signed PDF → verdict and, only for `OK`, one document with its claims (SPEC §5.14.3, §5.14.4, DV-65,
 * DV-68). The signature, the chain and the signer are checked first and in full; what the document says
 * is read only after that, and only when the signer is an institution that ProofPass knows.
 */
import { VCT } from '@proofpass/core';
import { levelOf, PDF_SIGNERS, type DocumentKind, type PdfSigner } from '../trust/signers';
import type { PdfRoot } from '../trust/pdf-roots';
import { VERDICT_BY_REASON, type AttestReason, type Evidence, type Verdict } from '../verdict';
import { buildChain, commonNameOf, maySignDocuments, parseCertificate } from '../marksheet/chain';
import { toMarksheetClaims } from '../marksheet/claims';
import { checkPdfSignature } from '../marksheet/pdf-signature';
import { demoBoard } from '../marksheet/profiles/demo-board';
import { digilockerHsc } from '../marksheet/profiles/digilocker-hsc';
import type { Profile } from '../marksheet/profiles/profile';
import { linesOfRows, readPages, type PageText } from '../marksheet/text';
import { isAadhaar, isAadhaarSigner } from './aadhaar';
import { readDegree } from './degree';
import type { ReadDocument } from './document';
import { lockerDocument } from './generic';
import { examOf, readMarksheet } from './marksheet';
import { signedDocument, type SignedBy } from './signed';
import { readStateBoard } from './state-board';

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
      /** The authority that is missing or the signature format; never the name of a signer. */
      detail?: string;
    };

/** The exact layouts, written from a real file (TA-13) or from our own test files. */
const PROFILES: readonly Profile[] = [demoBoard, digilockerHsc];

interface Facts {
  /** Compared with what the signer may issue. */
  kind: DocumentKind;
  document: ReadDocument;
}
/**
 * From an exact layout in the order of the file, or else by the places on the page: first the papers of a
 * State Board, then the reader that finds all its values.
 */
function factsOf(
  signer: PdfSigner,
  { raw: text, rows }: PageText,
  lines: readonly string[],
  at: Date,
): Facts | null {
  const profile = PROFILES.find((p) => p.signerIds.includes(signer.id) && p.matches(text));
  const raw = profile?.extract(text);
  const claims = raw && toMarksheetClaims(raw);
  if (claims) return { kind: raw.examLevel, document: { vct: VCT.MARKSHEET, claims } };
  const stateBoard = readStateBoard(rows);
  if (stateBoard !== undefined) return stateBoard;
  const degree = readDegree(lines, at);
  if (degree) return { kind: 'DEGREE', document: degree };
  const marksheet = readMarksheet(lines, at);
  return marksheet && { kind: examOf(lines)?.level ?? 'OTHER', document: marksheet };
}

/** Everything that a recognised institution says; what cannot be read is left out, not guessed. */
function readDocument(signer: PdfSigner, by: SignedBy, text: PageText, at: Date): ReadDocument {
  const lines = linesOfRows(text.rows);
  const facts = factsOf(signer, text, lines, at);
  // Signed by an institution that does not issue such a paper: no fact is taken from it.
  if (facts && !signer.mayIssue.includes(facts.kind)) return signedDocument(by, true, null);
  return (
    facts?.document ??
    (signer.authority ? lockerDocument(lines, signer.authority) : null) ??
    signedDocument(by, true, lines)
  );
}

/** Text of an untrusted file, for the screen of the person who chose it. */
const printable = (text: string): string =>
  text
    .replace(/[\p{C}\s]+/gu, ' ')
    .trim()
    .slice(0, 160);

export async function verifyDocumentPdf(
  pdf: Uint8Array,
  roots: readonly PdfRoot[],
  at: Date = new Date(),
  signers: readonly PdfSigner[] = PDF_SIGNERS,
): Promise<DocumentResult> {
  let evidence: Evidence | null = null;
  let signerLabel: string | null = null;
  const rejected = (
    reason: Exclude<AttestReason, 'OK'>,
    detail?: string | null,
  ): DocumentResult => ({
    verdict: VERDICT_BY_REASON[reason],
    reason,
    evidence,
    signerLabel,
    ...(detail && printable(detail) ? { detail: printable(detail) } : {}),
  });

  const signature = await checkPdfSignature(pdf);
  if (!signature.ok) return rejected(signature.reason, signature.detail);
  const { signer, embedded, signingTime } = signature;
  // A time in the future proves nothing: then today decides.
  const signedAt = signingTime && signingTime <= at ? signingTime : null;
  const chain = buildChain(signer, embedded, roots, signedAt ?? at);
  if (!chain.root) return rejected('CHAIN_NOT_TRUSTED', chain.missing);
  if (!maySignDocuments(signer)) return rejected('CHAIN_NOT_TRUSTED');

  const who = levelOf(signer, chain.root.evidence, signers);
  // The name of a private person is not returned.
  if (who.level === 3) return rejected('SIGNER_NOT_ALLOWLISTED');
  evidence = chain.root.evidence;
  signerLabel = who.level === 1 ? who.signer.label : who.organisation;
  if (isAadhaarSigner(who.organisation)) return rejected('AADHAAR_PDF');

  const by: SignedBy = {
    organisation: who.organisation,
    trustRoot: commonNameOf(parseCertificate(chain.root.raw)) ?? chain.root.id,
    signedAt,
  };
  // The text of an organisation that we do not know is not even opened.
  let document: ReadDocument = signedDocument(by, false, null);
  if (who.level === 1) {
    const text = (await readPages(pdf)) ?? { raw: '', rows: [] };
    if (isAadhaar(linesOfRows(text.rows))) return rejected('AADHAAR_PDF');
    document = readDocument(who.signer, by, text, at);
  }
  return { verdict: 'CRYPTO_VERIFIED', reason: 'OK', evidence, signerLabel, ...document };
}
