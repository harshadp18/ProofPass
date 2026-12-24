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
import { clearFields } from './clear';
import type { Incomplete, ReadDocument } from './document';
import { factsOf, isAadhaar } from './facts';
import { lockerDocument } from './generic';
import { bodyRows, mentionsDigiLocker } from './notes';
import { printable } from './printable';
import { signedDocument, type SignedBy } from './signed';

export type DocumentResult =
  | ({
      verdict: 'CRYPTO_VERIFIED';
      reason: 'OK';
      evidence: Evidence;
      signerLabel: string;
      /** Only of a "Signed document": what could not be read, or why it is not more. */
      incomplete?: Incomplete[];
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

type Read = ReadDocument & { incomplete?: Incomplete[] };

/** A signer may only issue its own papers; every other type is not repeated either. */
function mayIssueType(signer: PdfSigner, type: string | undefined): boolean {
  const kinds = /^class 10 /i.test(type ?? '')
    ? (['CLASS_10'] as const)
    : /^class 12 /i.test(type ?? '')
      ? (['CLASS_12'] as const)
      : /marksheet/i.test(type ?? '')
        ? (['CLASS_10', 'CLASS_12', 'DEGREE'] as const)
        : /degree/i.test(type ?? '')
          ? (['DEGREE'] as const)
          : null;
  return !kinds || kinds.some((k) => signer.mayIssue.includes(k));
}

/** Everything that a recognised institution says; what cannot be read is left out, not guessed. */
function readDocument(signer: PdfSigner, by: SignedBy, text: PageText, at: Date): Read {
  const facts = factsOf(signer.id, text, linesOfRows(text.rows), at);
  // Signed by an institution that does not issue such a paper: no fact is taken from it.
  if (facts && !signer.mayIssue.includes(facts.kind)) return signedDocument(by, true);
  if (facts) return facts.document;
  const listed =
    signer.authority && lockerDocument(linesOfRows(bodyRows(text.rows)), signer.authority);
  if (listed) return listed;
  const clear = clearFields(text, at);
  if (!mayIssueType(signer, clear.documentType)) return signedDocument(by, true);
  // Without a heading of known words the type is neutral: the heading itself is not repeated.
  const documentType =
    clear.documentType ?? (signer.isDigiLocker ? 'DigiLocker document' : undefined);
  const { incomplete } = clear;
  return {
    ...signedDocument(by, true, { ...clear, documentType }),
    ...(incomplete.length > 0 ? { incomplete } : {}),
  };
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
  let document: Read = signedDocument(by, false);
  if (who.level === 1) {
    const { signer: known } = who;
    const text = (await readPages(pdf)) ?? { raw: '', rows: [] };
    if (isAadhaar(linesOfRows(text.rows))) return rejected('AADHAAR_PDF');
    if (!known.isDigiLocker) document = readDocument(known, by, text, at);
    // Its organisations could also sign other things: DigiLocker is the source only when the signed
    // text says so (DV-77). A page without any text cannot say it, so there only the signer is named.
    else if (mentionsDigiLocker(linesOfRows(text.rows).join(' ')) || mentionsDigiLocker(text.raw))
      document = readDocument(known, { ...by, organisation: known.label }, text, at);
    else {
      signerLabel = who.organisation;
      if (text.rows.length === 0) document = { ...signedDocument(by, true), incomplete: ['PAGE'] };
    }
  }
  return { verdict: 'CRYPTO_VERIFIED', reason: 'OK', evidence, signerLabel, ...document };
}
