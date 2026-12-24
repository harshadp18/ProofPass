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
  type Verdict,
} from "@proofpass/core/api/bridge";
import type { IssuerResolveResponse } from "@proofpass/core/api/platform";
import { VCT, VCTS_BY_KIND } from "@proofpass/core/vct";
import { apiFetch } from "@/lib/api-client";
import { checkCredential, InvalidCredentialError } from "./offers";
import { qrKind, type QrKind } from "./qr-plan";
import type { Seen } from "./qr-scan";
import type { VaultCredential } from "./vault";

export type DocumentKind = "AADHAAR" | "MARKSHEET" | "OTHER";

/** What would be sent after the consent. Until then it is only in the memory of this tab. */
export type Chosen =
  | { send: "AADHAAR_QR"; qr: string }
  | { send: "SIGNED_QR"; payload: string }
  | { send: "PDF"; pdf: Blob };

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
  { file: "locker-marksheet-10.pdf", label: "Class 10, other layout" },
  { file: "marksheet-qr-signed.png", label: "Picture, signed QR" },
  { file: "marksheet-qr-link.png", label: "Picture, QR with a link" },
] as const;
export const OTHER_FIXTURES = [
  { file: "locker-degree.pdf", label: "Degree certificate" },
  { file: "locker-licence.pdf", label: "Driving licence" },
  { file: "locker-income.pdf", label: "Income certificate" },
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

const REASON_TEXT: Record<AttestReason, string> = {
  OK: "The digital signature is genuine and matches the content.",
  CLAIMS_INCOMPLETE:
    "The signature is genuine, but a field we need is missing or unclear. Nothing was issued.",
  DIGEST_MISMATCH: "A trusted signature is there, but it does not match the content.",
  NOT_SECURE_QR: "This is not an Aadhaar Secure QR code.",
  QR_CORRUPT: "The data in the QR code is damaged. Try a sharper picture of the original.",
  UNKNOWN_SIGNER: "The code was signed by a key that ProofPass does not trust.",
  LAYOUT_NOT_SUPPORTED:
    "The signature is genuine, but we can't read this layout yet. Nothing was issued.",
  BYTES_OUTSIDE_SIGNATURE:
    "Something was added after signing. Upload the original file exactly as you downloaded it.",
  BAD_CONTENTS_GAP: "The signature in this file is damaged. Upload the original file.",
  BAD_CMS: "The signature in this file is damaged. Upload the original file.",
  NO_SIGNATURE:
    "This PDF has no digital signature. Printing or saving it again removes the signature: upload the original file exactly as you downloaded it.",
  UNSUPPORTED_SIGNATURE: "This type of digital signature is not supported.",
  CHAIN_NOT_TRUSTED: "The certificate does not come from an authority that ProofPass trusts.",
  SIGNER_NOT_ALLOWLISTED: "The signature is valid, but the signer is not a board that ProofPass knows, and not DigiLocker.",
  PDF_ENCRYPTED: "This PDF has a password. Remove the password first.",
  PDF_UNREADABLE: "This file is not a readable PDF.",
};
export const reasonText = (reason: AttestReason): string => REASON_TEXT[reason];

/** A message for the holder. */
export class DocumentError extends Error {
  constructor(
    message: string,
    readonly title?: string,
  ) {
    super(message);
  }
}

export const LEGACY_XML_TEXT =
  "This is an older unsigned Aadhaar XML QR code without a UIDAI digital signature. Please download a fresh e-Aadhaar PDF from myaadhaar.uidai.gov.in and upload the PDF directly here.";

/** An old XML code has no signature that could be checked, so it is refused at once. */
export function refuseLegacyQr(text: string): string {
  if (qrKind(text.trim()) === "LEGACY_XML") throw new DocumentError(LEGACY_XML_TEXT);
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

/** Looks for a signed QR code of a wanted kind in a photo, a screenshot or a PDF. */
async function scan(
  file: Blob,
  wanted: readonly QrKind[],
  seen: Seen,
  password?: string,
): Promise<string | null> {
  if (file.size > MAX_LOCAL_BYTES)
    throw new DocumentError("This file is too large. Use a file under 30 MB.");
  const { findSignedQr, openQrReader } = await import("./qr-scan");
  const reader = await openQrReader().catch(() => {
    throw new DocumentError(READER_TEXT);
  });
  try {
    if (file.type === "application/pdf") {
      const { visitPages, PdfPasswordError } = await import("./pdf-pages");
      const data = await file.arrayBuffer();
      return await visitPages(data, password, (page) =>
        findSignedQr(page, reader, wanted, seen),
      ).catch((e: unknown) => {
        if (e instanceof PdfPasswordError) throw new PasswordNeeded(e.wrong);
        throw new DocumentError("We couldn't open this PDF. Download it again, or use a picture.");
      });
    }
    const picture = await createImageBitmap(file).catch(() => {
      throw new DocumentError("This picture can't be opened here. Use a JPEG, a PNG or the PDF.");
    });
    return await findSignedQr(picture, reader, wanted, seen).finally(() => picture.close());
  } finally {
    reader.close();
  }
}

/** A signed PDF names the bytes that its signature covers. The bridge checks the signature. */
const looksSigned = async (file: Blob) =>
  new TextDecoder("latin1").decode(await file.arrayBuffer()).includes("/ByteRange");

/**
 * An Aadhaar document: a photo, a screenshot or a PDF. The QR code is enough, so the file and its
 * password stay in this browser. Only the signed PDF of DigiLocker, which has no Secure QR code, is
 * itself the proof.
 */
export async function readAadhaarFile(file: Blob, password?: string): Promise<Chosen> {
  const isPdf = file.type === "application/pdf";
  if (!isPdf && !file.type.startsWith("image/"))
    throw new DocumentError("Use a picture or a PDF of the document.");
  const seen: Seen = { legacy: false, other: null };
  const qr = await scan(file, ["SECURE"], seen, password);
  if (qr !== null) return { send: "AADHAAR_QR", qr };
  if (isPdf && password === undefined && (await looksSigned(file)))
    return { send: "PDF", pdf: await readPdf(file) };
  if (seen.legacy) throw new DocumentError(LEGACY_XML_TEXT);
  // Another kind of code: the check on this device explains why it is refused.
  if (seen.other !== null) return { send: "AADHAAR_QR", qr: seen.other };
  throw new DocumentError(
    "We couldn't find a QR code. Use the PDF from UIDAI or DigiLocker, or a sharper picture of the whole document.",
  );
}

export const PICTURE_TITLE = "Picture scanned, not verified";
const ORIGINAL_TEXT =
  "Nothing was sent or issued. To verify this document, upload the original signed PDF from DigiLocker exactly as you downloaded it.";

/** A marksheet or another document: the signed PDF, or a picture whose QR code has a signature. */
export async function readSignedDocument(file: Blob): Promise<Chosen> {
  if (file.type === "application/pdf") return { send: "PDF", pdf: await readPdf(file) };
  if (file.type !== "image/jpeg" && file.type !== "image/png")
    throw new DocumentError("Use the signed PDF, or a JPEG or PNG picture.");
  const seen: Seen = { legacy: false, other: null };
  const text = await scan(file, ["SIGNED", "SECURE"], seen);
  if (text !== null)
    return qrKind(text) === "SECURE"
      ? { send: "AADHAAR_QR", qr: text }
      : { send: "SIGNED_QR", payload: text };
  throw new DocumentError(
    seen.other !== null || seen.legacy
      ? `The QR code in this picture has no digital signature: it holds only a link or plain text, which anybody could print. ${ORIGINAL_TEXT}`
      : `We found no QR code with a digital signature in this picture, and a picture alone cannot prove that a document is genuine. ${ORIGINAL_TEXT}`,
    PICTURE_TITLE,
  );
}

export type CheckedDocument =
  | { minted: true; result: Extract<AttestResponse, { minted: true }>; credential: VaultCredential }
  | { minted: false; result: Extract<AttestResponse, { minted: false }> };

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
): Promise<CheckedDocument> {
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

async function checkAadhaarQr(qr: string, bridge: IssuerResolveResponse): Promise<CheckedDocument> {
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
export function checkDocument(
  chosen: Chosen,
  bridge: IssuerResolveResponse,
): Promise<CheckedDocument> {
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
