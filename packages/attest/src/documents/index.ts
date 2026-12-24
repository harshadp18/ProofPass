/**
 * Signed PDF → verdict and, only for `OK`, one document with its claims (SPEC §5.14.3, §5.14.4, DV-65,
 * DV-68). The signature, the chain and the signer are checked first and in full; what the document says
 * is read only after that, and only when the signer is an institution that ProofPass knows.
 */
import { levelOf, PDF_SIGNERS, type PdfSigner } from '../trust/signers';
import type { PdfRoot } from '../trust/pdf-roots';
import { VERDICT_BY_REASON, type AttestReason, type Evidence, type Verdict } from '../verdict';
import { buildChain, commonNameOf, maySignDocuments, parseCertificate } from '../marksheet/chain';
import { checkPdfSignature } from '../marksheet/pdf-signature';
import { linesOfRows, type PageText } from '../marksheet/rows';
import { readPages } from '../marksheet/text';
import { isAadhaarSigner } from './aadhaar';
import type { ReadDocument } from './document';
import { factsOf, isAadhaar } from './facts';
import { lockerDocument } from './generic';
import { printable } from './printable';
import { signedDocument, type SignedBy } from './signed';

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
      /** Where the file of the missing authority should be, for our own list. */
      issuerAddress?: string;
    };

/** Everything that a recognised institution says; what cannot be read is left out, not guessed. */
function readDocument(signer: PdfSigner, by: SignedBy, text: PageText, at: Date): ReadDocument {
  const lines = linesOfRows(text.rows);
  const facts = factsOf(signer.id, text, lines, at);
  // Signed by an institution that does not issue such a paper: no fact is taken from it.
  if (facts && !signer.mayIssue.includes(facts.kind)) return signedDocument(by, true, null);
  return (
    facts?.document ??
    (signer.authority ? lockerDocument(lines, signer.authority) : null) ??
    signedDocument(by, true, lines)
  );
}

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
  if (!chain.root)
    return {
      ...rejected('CHAIN_NOT_TRUSTED', chain.missing),
      ...(chain.address ? { issuerAddress: chain.address } : {}),
    };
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
