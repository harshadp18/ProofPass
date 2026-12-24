/**
 * Compares a checked document with what this wallet holds already, on this device only: its name with
 * the names of other documents (DV-78), and an original PDF with its picture card (DV-79). It is a hint
 * for the holder: a genuine document still does not prove whose it is (D-28).
 */
import { VCT } from "@proofpass/core/vct";
import type { ScannedCard, VaultCredential } from "./vault";

type Known = Pick<VaultCredential, "source" | "evidence" | "claims" | "nameMatch" | "vct">;

const words = (name: string): string =>
  name
    .normalize("NFKC")
    .toLowerCase()
    .split(/[^\p{L}\p{M}]+/u)
    .filter(Boolean)
    .sort()
    .join(" ");

/** The same words, whatever their case and order: "HOLDER ONE Demo" is "Demo Holder One". */
export const isSameName = (a: string, b: string): boolean => words(a) === words(b);

const nameIn = ({ claims }: Known) => claims.name ?? claims.studentName ?? claims.holderName;

/**
 * `true`: the wallet has names from checked documents, and none of them is this one. An Aadhaar decides
 * when there is one. `isTest`: a test document says nothing about a real one, and the other way round.
 */
export function differsFromWallet(
  name: string | null,
  credentials: readonly Known[],
  isTest?: boolean,
): boolean {
  if (!name) return false;
  const known = credentials.filter(
    (c) =>
      c.source === "DOCUMENT_BRIDGE" &&
      c.nameMatch !== "NOT_MATCHED" &&
      typeof nameIn(c) === "string" &&
      (isTest === undefined || (c.evidence === "TEST") === isTest),
  );
  const aadhaar = known.filter((c) => c.vct === VCT.AADHAAR_QR);
  const names = (aadhaar.length > 0 ? aadhaar : known).map((c) => String(nameIn(c)));
  return names.length > 0 && !names.some((n) => isSameName(n, name));
}

export interface CheckedPdf {
  /** Kind of the paper, from the same fixed list as the one of the card. */
  type: string;
  name: string | null;
  claims: Readonly<Record<string, unknown>>;
}

const PLAIN = "Marksheet";
/** "Marksheet" on a card can be of any class: the class was not readable. */
const isSameType = (a: string, b: string): boolean =>
  a === b || ([a, b].includes(PLAIN) && [a, b].every((type) => /marksheet$/i.test(type)));

/** The card only gives the question: every value of the credential comes from the PDF. */
export function matchesCard(card: Pick<ScannedCard, "type" | "fields">, pdf: CheckedPdf): boolean {
  const field = (label: string) => card.fields.find((f) => f.label === label)?.value.trim() || null;
  const isSame = (printed: string | null, claim: unknown) =>
    printed === null || printed === String(claim ?? "");
  const name = field("Name");
  return (
    isSameType(card.type, pdf.type) &&
    name !== null &&
    pdf.name !== null &&
    isSameName(name, pdf.name) &&
    isSame(field("Year"), pdf.claims.passingYear ?? pdf.claims.graduationYear) &&
    isSame(field("Valid until"), pdf.claims.validUntil)
  );
}
