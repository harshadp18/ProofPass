/**
 * Documents checked by the Document Bridge (SPEC §9.26, §9.27), after the holder agreed. A picture is
 * decoded in this browser and never leaves it: only the text of a signed QR code goes to the bridge. A
 * signed PDF must be sent as a file, because its signature covers every byte.
 */
import { createPopJwt, generateP256 } from "@proofpass/core";
import {
  AttestAadhaarRequest,
  AttestNonceResponse,
  AttestResponse,
  AttestSignedQrRequest,
  type AttestReason,
  type Incomplete,
  type SignatureDates,
  type Verdict,
} from "@proofpass/core/api/bridge";
import type { IssuerResolveResponse } from "@proofpass/core/api/platform";
import type { Paper, ScannedPaper } from "@proofpass/attest/browser";
import { VCT, VCTS_BY_KIND } from "@proofpass/core/vct";
import { apiFetch } from "@/lib/api-client";
import { fileKind, HEAD_BYTES } from "./file-kind";
import { checkCredential, InvalidCredentialError } from "./offers";
import { qrKind, type QrKind } from "./qr-plan";
import type { Seen } from "./qr-scan";
import type { VaultCredential } from "./vault";

export type DocumentKind = "AADHAAR" | "MARKSHEET" | "OTHER";

/** What would be sent after the consent. Until then it is only in the memory of this tab. */
export type Chosen =
  | { send: "AADHAAR_QR"; qr: string }
  | { send: "SIGNED_QR"; payload: string }
  /**
   * `paper` and `name`: what its text looks like here. The bridge decides, after it has checked the
   * signature; the name is only shown to the holder.
   */
  | { send: "PDF"; pdf: Blob; paper: Paper; name: string | null };

/** A picture without a signature: its text was read here, and nothing of it is ever sent (DV-75). */
export interface Scanned {
  scanned: ScannedPaper;
  /** The picture has a QR code that nobody here can check. */
  hasCode: boolean;
}

/** Off: every picture without a signed QR code is refused. */
export const canScanImages = process.env.NEXT_PUBLIC_IMAGE_SCAN_ENABLED === "true";

/** Not set: the document screens have no bridge and are not offered. */
export const BRIDGE_ORIGIN = process.env.NEXT_PUBLIC_BRIDGE_ORIGIN || null;
export const hasDemoFixtures = process.env.NEXT_PUBLIC_DEMO_FIXTURES === "true";

/** An Aadhaar document is read on this device only, so this limit just protects its memory. */
const MAX_LOCAL_BYTES = 30_000_000;

/**
 * A PDF above this is not sent. Below the 5,000,000 bytes of the SPEC, because the hosting plan
 * takes 4.5 MB per request (DV-45).
 */
export const MAX_PDF_BYTES = 4_400_000;

/** Test documents of `packages/attest/scripts/gen-fixtures.ts`. */
export const MARKSHEET_FIXTURES = [
  { file: "marksheet-good.pdf", label: "Class 12 marksheet" },
  { file: "marksheet-tampered.pdf", label: "Changed file" },
  { file: "marksheet-unsigned.pdf", label: "No signature" },
  { file: "marksheet-personal-cert.pdf", label: "Personal certificate" },
  { file: "marksheet-rsa-sha1.pdf", label: "Older signature format" },
  { file: "marksheet-company.pdf", label: "Signed by another company" },
  { file: "locker-marksheet-10.pdf", label: "Class 10, other layout" },
  { file: "marksheet-qr-signed.png", label: "Picture, signed QR" },
  { file: "marksheet-qr-link.png", label: "Picture, QR with a link" },
] as const;
export const OTHER_FIXTURES = [
  { file: "locker-degree.pdf", label: "Degree certificate" },
  { file: "locker-licence.pdf", label: "Driving licence" },
  { file: "locker-income.pdf", label: "Income certificate" },
  { file: "locker-licence-locker.pdf", label: "Licence, DigiLocker layout" },
  { file: "locker-licence-expired.pdf", label: "Expired licence" },
  { file: "locker-degree-nad.pdf", label: "Degree, DigiLocker layout" },
] as const;
export const AADHAAR_FIXTURES = [
  { file: "aadhaar-holder-one.png", label: "Demo Holder One" },
  { file: "aadhaar-holder-two.png", label: "Demo Holder Two" },
  { file: "aadhaar-tampered.png", label: "Tampered QR" },
  { file: "aadhaar-stranger.png", label: "Unknown signer" },
] as const;

export const VERDICT_VIEW: Record<Verdict, { tone: "ok" | "bad" | "warn"; text: string }> = {
  CRYPTO_VERIFIED: { tone: "ok", text: "Signature verified" },
  TAMPERED_SIGNATURE: { tone: "bad", text: "This document was changed. Nothing was issued." },
  UNTRUSTED_OR_UNSIGNED: {
    tone: "warn",
    text: "We couldn't verify a trusted signature. Nothing was issued.",
  },
};

const CHANGED =
  "This copy was changed or saved again after signing. Download it again from DigiLocker.";
const REASON_TEXT: Record<AttestReason, string> = {
  OK: "The digital signature is genuine and matches the content.",
  CLAIMS_INCOMPLETE:
    "The signature is genuine, but a field we need is missing or unclear. Nothing was issued.",
  DIGEST_MISMATCH: CHANGED,
  NOT_SECURE_QR: "This is not an Aadhaar Secure QR code.",
  QR_CORRUPT: "The data in the QR code is damaged. Try a sharper picture of the original.",
  UNKNOWN_SIGNER: "The code was signed by a key that ProofPass does not trust.",
  LAYOUT_NOT_SUPPORTED:
    "The signature is genuine, but we can't read this layout yet. Nothing was issued.",
  BYTES_OUTSIDE_SIGNATURE: CHANGED,
  BAD_CONTENTS_GAP: CHANGED,
  BAD_CMS: "The signature in this file is damaged. Upload the original file.",
  NO_SIGNATURE:
    "This copy has no signature. It may be a print, scan or compressed copy.",
  UNSUPPORTED_SIGNATURE: "This signature format isn't supported yet.",
  CHAIN_NOT_TRUSTED: "The signature is intact, but we don't recognise the authority behind it.",
  SIGNER_NOT_ALLOWLISTED:
    "This file was signed with a private person's certificate, not by an institution.",
  PDF_ENCRYPTED: "This PDF has a password. Remove the password first.",
  PDF_UNREADABLE: "This file is not a readable PDF.",
  AADHAAR_PDF:
    "The signature is genuine, but an Aadhaar document is not read here. Use the QR code of the document in the Aadhaar tab.",
};
/** The same codes for the text of a QR code, where no file was changed or saved again. */
const QR_REASON_TEXT: Partial<Record<AttestReason, string>> = {
  DIGEST_MISMATCH: "A trusted signature is there, but it does not match the content.",
  NO_SIGNATURE: "This QR code has no digital signature.",
  UNSUPPORTED_SIGNATURE: "This type of digital signature is not supported.",
};
const MAX_DETAIL = 160;

const longDate = (day: string) =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString("en-IN", {
    timeZone: "UTC",
    day: "numeric",
    month: "long",
    year: "numeric",
  });

/** The day of the signature, and whether the certificate of the signer ended after it (DV-73). */
export function signatureText({ signedOn, validTo, state }: SignatureDates): string {
  const day = signedOn ? `Signed on ${longDate(signedOn)}.` : "The file does not say when it was signed.";
  return state === "EXPIRED_SINCE"
    ? `${day} The signer's certificate was valid then and has since expired, on ${longDate(validTo)}. That does not affect this signature.`
    : day;
}

/** `detail` is text from an untrusted file. It is shown as plain text only. */
export function reasonText(
  {
    reason,
    detail,
    signature,
  }: { reason: AttestReason; detail?: string; signature?: SignatureDates },
  sent: Chosen["send"] = "PDF",
): string {
  if (reason !== "OK" && signature?.state === "NOT_VALID_WHEN_SIGNED")
    return `The signer's certificate was not valid ${signature.signedOn ? `on the day of the signature, ${longDate(signature.signedOn)}` : "today, and the file has no usable signing time"}. It was valid from ${longDate(signature.validFrom)} to ${longDate(signature.validTo)}.`;
  const text = (sent !== "PDF" && QR_REASON_TEXT[reason]) || REASON_TEXT[reason];
  const named = detail && (reason === "CHAIN_NOT_TRUSTED" || reason === "UNSUPPORTED_SIGNATURE");
  return named ? `${text.slice(0, -1)}: ${detail.slice(0, MAX_DETAIL)}.` : text;
}

const UNREAD: Partial<Record<Incomplete, string>> = {
  NAME: "name",
  BIRTH_DATE: "birth date",
  EXPIRY_DATE: "expiry date",
  LICENCE_STATUS: "status of the licence",
  BOARD: "board",
  EXAM: "exam",
  YEAR: "year",
  RESULT: "result",
  MARKS: "percentage or CGPA",
  UNIVERSITY: "university",
  DEGREE: "degree",
};
const REST = "The credential holds only what is clear.";

/** What "Signature verified" does not mean for a signed document, and what is missing (DV-69, DV-77). */
export function signedDocumentText(
  claims: Record<string, unknown>,
  incomplete: readonly Incomplete[] = [],
): string {
  const signer = String(claims.signedBy).slice(0, MAX_DETAIL);
  if (claims.issuerRecognised !== true)
    return `Signed by ${signer}. ProofPass does not recognise this organisation as an issuer.`;
  if (incomplete.includes("PAGE"))
    return `Genuine ${claims.documentType === "DigiLocker document" ? "DigiLocker document" : `document signed by ${signer}`}. We could not read its details.`;
  if (incomplete.includes("LICENCE_NOT_VALID"))
    return "The signature is genuine, but this licence is not valid today. It can't be used to prove a valid licence.";
  if (incomplete.includes("DATES"))
    return `The signature is genuine, but the dates on this document do not fit together. ${REST}`;
  if (incomplete.includes("AWARD"))
    return `The signature is genuine, but the document does not clearly say that the degree was awarded. ${REST}`;
  const missing = incomplete.flatMap((code) => UNREAD[code] ?? []);
  if (missing.length > 0) {
    const last = missing.pop()!;
    return `The signature is genuine, but we could not read the ${missing.length > 0 ? `${missing.join(", ")} and ` : ""}${last}. ${REST}`;
  }
  return incomplete.length > 0
    ? "The signature is genuine, but we could not read every detail."
    : "The signature is genuine. ProofPass does not read the details of this kind of document.";
}

/** A message for the holder. */
export class DocumentError extends Error {
  readonly title?: string;
  /** Shown in small text, so that a tester can report it. */
  readonly code?: string;
  /** The document belongs in the Aadhaar tab, which has its own consent text. */
  readonly aadhaar?: boolean;
  /** One more line under the message. */
  readonly note?: string;
  constructor(
    message: string,
    more: { title?: string; code?: string; aadhaar?: boolean; note?: string } = {},
  ) {
    super(message);
    Object.assign(this, more);
  }
}

export const LEGACY_XML_TEXT =
  "This is an older unsigned Aadhaar XML QR code without a UIDAI digital signature. Please download a fresh e-Aadhaar PDF from myaadhaar.uidai.gov.in and upload the PDF directly here.";

/** An old XML code has no signature that could be checked, so it is refused at once. */
export function refuseLegacyQr(text: string): string {
  if (qrKind(text.trim()) === "LEGACY_XML") throw new DocumentError(LEGACY_XML_TEXT, { code: "AADHAAR_OLD_QR" });
  return text.trim();
}

const READER_TEXT =
  "The reader for documents could not be loaded. Check your connection and try again.";

/** The PDF needs its password; `wrong` after a password that did not open it. */
export class PasswordNeeded extends Error {
  constructor(readonly wrong: boolean) {
    super("password");
  }
}

/** The kind that the bytes have, whatever the name says. */
async function kindOf(file: Blob) {
  try {
    return fileKind(new Uint8Array(await file.slice(0, HEAD_BYTES).arrayBuffer()));
  } catch {
    throw new DocumentError("We couldn't read this file. Choose it again.");
  }
}

async function withQrReader<T>(
  run: (find: (page: HTMLCanvasElement | ImageBitmap, wanted: readonly QrKind[], seen: Seen) => Promise<string | null>) => Promise<T>,
): Promise<T> {
  const { findSignedQr, openQrReader } = await import("./qr-scan");
  const reader = await openQrReader().catch(() => {
    throw new DocumentError(READER_TEXT);
  });
  try {
    return await run((page, wanted, seen) => findSignedQr(page, reader, wanted, seen));
  } finally {
    reader.close();
  }
}
function checkSize(file: Blob) {
  if (file.size > MAX_LOCAL_BYTES)
    throw new DocumentError("This file is too large. Use a file under 30 MB.");
}

/** Turned as the camera says (EXIF). */
async function openPicture(file: Blob): Promise<ImageBitmap> {
  try {
    return await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    const isHeic = (await kindOf(file)) === "image/heic";
    throw new DocumentError(
      isHeic
        ? "This is a HEIC picture. Save it as JPEG and try again."
        : "This picture can't be opened here. Use a JPEG, a PNG or the PDF.",
      { code: isHeic ? "IMAGE_HEIC" : "IMAGE_UNREADABLE" },
    );
  }
}

/** Looks for a signed QR code of a wanted kind in a photo or a screenshot. */
async function scan(file: Blob, wanted: readonly QrKind[], seen: Seen): Promise<string | null> {
  checkSize(file);
  return withQrReader(async (find) => {
    const picture = await openPicture(file);
    return find(picture, wanted, seen).finally(() => picture.close());
  });
}

const UNKNOWN_PAPER: Paper = { kind: "UNKNOWN", type: "Other document" };
const NO_SECURE_QR =
  "This Aadhaar PDF has no signed QR code we can check. Download e-Aadhaar from the UIDAI website and try again.";

/**
 * A PDF from any tab. It is opened here first, so that an Aadhaar PDF is never sent: of that only the
 * digits of its QR code are used. The password is used here and nowhere else.
 */
async function readAnyPdf(file: Blob, tab: DocumentKind, password?: string): Promise<Chosen> {
  checkSize(file);
  const { withPdf, PdfPasswordError, PdfReaderError } = await import("./pdf-pages");
  const { nameOnPage, namesUidai, paperOf } = await import("@proofpass/attest/browser");
  const data = await file.arrayBuffer().catch(() => {
    throw new DocumentError("We couldn't read this file. Choose it again.");
  });
  // Before pdf.js takes over the buffer.
  const signedByUidai = namesUidai(new Uint8Array(data));
  const chosen = await withPdf(data, password, async (pdf): Promise<Chosen | null> => {
    const text = await pdf.text().catch(() => null);
    const paper: Paper = signedByUidai
      ? { kind: "AADHAAR", type: "Aadhaar" }
      : text
        ? paperOf(text, new Date())
        : UNKNOWN_PAPER;
    const isAadhaar = paper.kind === "AADHAAR";
    // A page without text can be a scan of an Aadhaar.
    const mayBeAadhaar =
      paper.kind === "UNKNOWN" && (tab === "AADHAAR" || !text || text.rows.length === 0);
    if (isAadhaar || mayBeAadhaar) {
      const seen: Seen = { legacy: false, other: null };
      const qr = await withQrReader((find) =>
        pdf.visitPages((page) => find(page, ["SECURE"], seen)),
      );
      if (qr !== null) return { send: "AADHAAR_QR", qr };
      if (seen.legacy) throw new DocumentError(LEGACY_XML_TEXT, { code: "AADHAAR_OLD_QR" });
      if (isAadhaar || tab === "AADHAAR")
        throw new DocumentError(NO_SECURE_QR, { code: "AADHAAR_NO_QR" });
    }
    if (password !== undefined)
      throw new DocumentError(REASON_TEXT.PDF_ENCRYPTED, { code: "PDF_ENCRYPTED" });
    return { send: "PDF", pdf: file, paper, name: text && nameOnPage(text, new Date()) };
  }).catch((e: unknown) => {
    if (e instanceof DocumentError) throw e;
    if (e instanceof PdfPasswordError) throw new PasswordNeeded(e.wrong);
    if (e instanceof PdfReaderError) throw new DocumentError(READER_TEXT);
    if (tab === "AADHAAR")
      throw new DocumentError("We couldn't open this PDF. Download it again, or use a picture.");
    // The bridge says what is wrong with it.
    return null;
  });
  if (chosen && chosen.send !== "PDF") return chosen;
  // The bytes of the file as they are: its signature covers every one of them.
  return {
    send: "PDF",
    pdf: await readPdf(file),
    paper: chosen?.paper ?? UNKNOWN_PAPER,
    name: chosen?.name ?? null,
  };
}

/** The name on the document, for the question whose it is. `null`: it can't be read on this device. */
export async function nameOn(chosen: Chosen): Promise<string | null> {
  if (chosen.send === "PDF") return chosen.name;
  const { nameInSecureQr, nameInSignedQr } = await import("@proofpass/attest/browser");
  return chosen.send === "SIGNED_QR" ? nameInSignedQr(chosen.payload) : nameInSecureQr(chosen.qr);
}

/**
 * An Aadhaar document: a photo, a screenshot or a PDF. The QR code is enough, so the file and its
 * password stay in this browser.
 */
export async function readAadhaarFile(file: Blob, password?: string): Promise<Chosen> {
  const kind = await kindOf(file);
  if (kind === "PDF") return readAnyPdf(file, "AADHAAR", password);
  // A forwarded picture can have no type or a wrong one, and a browser may know more kinds than we do.
  if (kind === null && !file.type.startsWith("image/"))
    throw new DocumentError("Use a picture or a PDF of the document.");
  const seen: Seen = { legacy: false, other: null };
  const qr = await scan(kind ? new Blob([file], { type: kind }) : file, ["SECURE"], seen);
  if (qr !== null) return { send: "AADHAAR_QR", qr };
  if (seen.legacy) throw new DocumentError(LEGACY_XML_TEXT, { code: "AADHAAR_OLD_QR" });
  // Another kind of code: the check on this device explains why it is refused.
  if (seen.other !== null) return { send: "AADHAAR_QR", qr: seen.other };
  throw new DocumentError(
    "We couldn't find a QR code. Use the PDF from UIDAI, or a sharper picture of the whole document.",
  );
}

export const PICTURE_TITLE = "Picture scanned, not verified";
export const UNSIGNED_IMAGE_TEXT =
  "Photos and scans can't be verified, because a printed page no longer carries the digital signature. In DigiLocker, open Issued Documents, download the original PDF, and upload that file without opening, editing or printing it first.";
export const AADHAAR_PICTURE_TEXT = "This looks like an Aadhaar QR code";
/** No public way to check such a code was found, so it is never opened and never counts as a proof. */
export const LOCKER_CODE_TEXT =
  "The picture has a QR code. This code can be checked in the DigiLocker app, if the paper is from DigiLocker. We did not open it, and it proves nothing here.";
/** Fewer clear words are a caption or a sign, and not a page of a document. */
const PAGE_WORDS = 12;

/** What the picture says, or `null` when this device finds no document in it. */
async function scanText(file: Blob, tab: DocumentKind): Promise<ScannedPaper | null> {
  const [{ OcrTimeout, readWords }, { pageOfWords, scannedPaper }] = await Promise.all([
    import("./ocr"),
    import("@proofpass/attest/browser"),
  ]).catch(() => {
    throw new DocumentError(READER_TEXT);
  });
  const picture = await openPicture(file);
  const { words, clear } = await readWords(picture)
    .catch((e: unknown) => {
      if (e instanceof OcrTimeout)
        throw new DocumentError(
          "Reading this picture took longer than 30 seconds, so we stopped. Use a smaller or sharper picture, or the original PDF.",
          { code: "IMAGE_TOO_SLOW" },
        );
      throw new DocumentError(READER_TEXT, { code: "IMAGE_READER" });
    })
    .finally(() => picture.close());
  const paper = scannedPaper(pageOfWords(words), new Date(), tab === "MARKSHEET");
  if (paper.kind === "AADHAAR")
    throw new DocumentError(
      "This looks like an Aadhaar document, but its QR code can't be read. Take a clearer photo of the QR code and add it in the Aadhaar tab. Nothing was saved.",
      { title: "Aadhaar QR code needed", code: "AADHAAR_NO_QR", aadhaar: true },
    );
  // Fields that could not be read stay empty for the holder, but an empty page makes no card.
  return clear >= PAGE_WORDS || paper.fields.some((f) => f.value) ? paper : null;
}

/**
 * A marksheet or another document: the signed PDF, or a picture whose QR code has a signature. Any
 * other picture stays in this browser: it can only fill an unverified card, and a link in its code is
 * not opened.
 */
export async function readSignedDocument(
  file: Blob,
  tab: DocumentKind,
  password?: string,
): Promise<Chosen | Scanned> {
  const kind = await kindOf(file);
  if (kind === "PDF") return readAnyPdf(file, tab, password);
  if (kind === null)
    throw new DocumentError("Use the signed PDF, exactly as you downloaded it.", {
      code: "NOT_A_PDF",
    });
  const seen: Seen = { legacy: false, other: null };
  // The type of the bytes, because the browser goes by it: the name can say `.pdf`.
  const image = new Blob([file], { type: kind });
  const text = await scan(image, ["SIGNED", "SECURE"], seen);
  if (seen.legacy || (text !== null && qrKind(text) === "SECURE"))
    throw new DocumentError("Aadhaar has its own tab, which says what is read from the code.", {
      title: AADHAAR_PICTURE_TEXT,
      code: "AADHAAR_QR",
      aadhaar: true,
    });
  if (text !== null) return { send: "SIGNED_QR", payload: text };
  const hasCode = seen.other !== null;
  const scanned = canScanImages ? await scanText(image, tab) : null;
  if (scanned) return { scanned, hasCode };
  throw new DocumentError(UNSIGNED_IMAGE_TEXT, {
    title: PICTURE_TITLE,
    code: "UNSIGNED_IMAGE",
    ...(hasCode ? { note: LOCKER_CODE_TEXT } : {}),
  });
}

/** "Verify with the original PDF" (DV-79): another picture would prove no more than the first. */
export async function readOriginalPdf(
  file: Blob,
  tab: DocumentKind,
  password?: string,
): Promise<Chosen> {
  if ((await kindOf(file)) !== "PDF")
    throw new DocumentError("Use the signed PDF, exactly as you downloaded it.", {
      code: "NOT_A_PDF",
    });
  return readAnyPdf(file, tab, password);
}

type Checked =
  | { minted: true; result: Extract<AttestResponse, { minted: true }>; credential: VaultCredential }
  | { minted: false; result: Extract<AttestResponse, { minted: false }> };
export type CheckedDocument = Checked & { sent: Chosen["send"] };

/** The bytes are read here, so that a file that changed on disk is noticed before it is sent. */
async function readPdf(file: Blob): Promise<Blob> {
  if (file.size > MAX_PDF_BYTES)
    throw new DocumentError("This PDF is too large. Use a file under 4.4 MB.");
  try {
    return new Blob([await file.arrayBuffer()], { type: "application/pdf" });
  } catch {
    throw new DocumentError("We couldn't read this file. Choose it again.");
  }
}

type BridgeVct = (typeof VCTS_BY_KIND.BRIDGE)[number];

/** Sends a document with a fresh nonce and a new holder key, and checks the credential. */
async function attest(
  bridge: IssuerResolveResponse,
  expected: readonly BridgeVct[],
  path: string,
  bodyOf: (proof: string) => unknown,
): Promise<Checked> {
  const url = `${bridge.origin}/api/v1/attest`;
  const { privateJwk, publicJwk } = await generateP256();
  const { cNonce } = await apiFetch(`${url}/nonce`, {
    method: "POST",
    body: {},
    schema: AttestNonceResponse,
  });
  const proof = await createPopJwt({
    holderPrivateJwk: privateJwk,
    audience: bridge.origin,
    nonce: cNonce,
    now: Math.floor(Date.now() / 1000),
  });
  const result = await apiFetch(`${url}/${path}`, {
    method: "POST",
    body: bodyOf(proof),
    schema: AttestResponse,
  });
  if (!result.minted) return { minted: false, result };
  const vct = expected.find((v) => v === result.vct);
  if (!vct) throw new InvalidCredentialError();

  const { claims, expiresAt, evidence } = await checkCredential(
    result.credential,
    bridge.origin,
    vct,
    publicJwk,
  );
  if (evidence !== result.evidence) throw new InvalidCredentialError();
  return {
    minted: true,
    result,
    credential: {
      id: crypto.randomUUID(),
      iss: bridge.origin,
      issuerName: bridge.name,
      vct,
      sdJwt: result.credential,
      holderPrivateJwk: privateJwk as VaultCredential["holderPrivateJwk"],
      claims,
      expiresAt,
      addedAt: new Date().toISOString(),
      source: "DOCUMENT_BRIDGE",
      evidence: result.evidence,
    },
  };
}

async function checkAadhaarQr(qr: string, bridge: IssuerResolveResponse): Promise<Checked> {
  // Any other QR code stays on this device.
  if (!AttestAadhaarRequest.shape.qr.safeParse(qr).success)
    return {
      minted: false,
      result: {
        minted: false,
        verdict: "UNTRUSTED_OR_UNSIGNED",
        reason: "NOT_SECURE_QR",
        evidence: null,
        signerLabel: null,
      },
    };
  return attest(
    bridge,
    [VCT.AADHAAR_QR],
    "aadhaar-qr",
    (proof) => ({ qr, proof, consent: true }) satisfies AttestAadhaarRequest,
  );
}

/** Call only after the holder agreed. The bridge finds out which document a PDF is. */
export const checkDocument = async (
  chosen: Chosen,
  bridge: IssuerResolveResponse,
): Promise<CheckedDocument> => ({ ...(await check(chosen, bridge)), sent: chosen.send });

function check(chosen: Chosen, bridge: IssuerResolveResponse): Promise<Checked> {
  if (chosen.send === "AADHAAR_QR") return checkAadhaarQr(chosen.qr, bridge);
  if (chosen.send === "SIGNED_QR")
    return attest(
      bridge,
      [VCT.MARKSHEET],
      "signed-qr",
      (proof) =>
        ({ payload: chosen.payload, proof, consent: true }) satisfies AttestSignedQrRequest,
    );
  return attest(bridge, VCTS_BY_KIND.BRIDGE, "marksheet-pdf", (proof) => {
    const form = new FormData();
    form.set("proof", proof);
    form.set("consent", "true");
    // The name on this device can hold a person's name: it is not sent.
    form.set("file", chosen.pdf, "document.pdf");
    return form;
  });
}
