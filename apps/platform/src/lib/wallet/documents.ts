/**
 * Documents checked by the Document Bridge (SPEC §9.26, §9.27), after the holder agreed. A picture is
 * decoded in this browser and never leaves it: only the digits of the QR code go to the bridge. A
 * marksheet must be sent as a file, because its signature covers every byte.
 */
import { createPopJwt, generateP256 } from "@proofpass/core";
import {
  AttestAadhaarRequest,
  AttestNonceResponse,
  AttestResponse,
  type AttestReason,
  type Verdict,
} from "@proofpass/core/api/bridge";
import type { IssuerResolveResponse } from "@proofpass/core/api/platform";
import { VCT } from "@proofpass/core/vct";
import { apiFetch } from "@/lib/api-client";
import { checkCredential, InvalidCredentialError } from "./offers";
import { qrKind } from "./qr-plan";
import type { Seen } from "./qr-scan";
import type { VaultCredential } from "./vault";

export type DocumentKind = "AADHAAR" | "MARKSHEET";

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
  SIGNER_NOT_ALLOWLISTED: "The signature is valid, but the signer is not a board that ProofPass knows.",
  PDF_ENCRYPTED: "This PDF has a password. Remove the password first.",
  PDF_UNREADABLE: "This file is not a readable PDF.",
};
export const reasonText = (reason: AttestReason): string => REASON_TEXT[reason];

/** A message for the holder. */
export class DocumentError extends Error {}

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

/**
 * Text of the QR code in a whole document: a photo, a screenshot or a PDF. The file and its password
 * are used in this browser only; the caller sends nothing but the returned text.
 */
export async function readAadhaarFile(file: Blob, password?: string): Promise<string> {
  const isPdf = file.type === "application/pdf";
  if (!isPdf && !file.type.startsWith("image/"))
    throw new DocumentError("Use a picture or a PDF of the document.");
  if (file.size > MAX_LOCAL_BYTES)
    throw new DocumentError("This file is too large. Use a file under 30 MB.");
  const { findSecureQr, openQrReader } = await import("./qr-scan");
  const reader = await openQrReader().catch(() => {
    throw new DocumentError(READER_TEXT);
  });
  const seen: Seen = { legacy: false, other: null };
  try {
    let found: string | null;
    if (isPdf) {
      const { visitPages, PdfPasswordError } = await import("./pdf-pages");
      const data = await file.arrayBuffer();
      found = await visitPages(data, password, (page) => findSecureQr(page, reader, seen)).catch(
        (e: unknown) => {
          if (e instanceof PdfPasswordError) throw new PasswordNeeded(e.wrong);
          throw new DocumentError("We couldn't open this PDF. Download it again, or use a picture.");
        },
      );
    } else {
      const picture = await createImageBitmap(file).catch(() => {
        throw new DocumentError("This picture can't be opened here. Use a JPEG, a PNG or the PDF.");
      });
      found = await findSecureQr(picture, reader, seen).finally(() => picture.close());
    }
    if (found !== null) return found;
    if (seen.legacy) throw new DocumentError(LEGACY_XML_TEXT);
    // Another kind of code: the check on this device explains why it is refused.
    if (seen.other !== null) return seen.other;
    throw new DocumentError(
      "We couldn't find a QR code. Use the PDF from UIDAI, or a sharper picture of the whole document.",
    );
  } finally {
    reader.close();
  }
}

export type CheckedDocument =
  | { minted: true; result: Extract<AttestResponse, { minted: true }>; credential: VaultCredential }
  | { minted: false; result: Extract<AttestResponse, { minted: false }> };

/** The bytes are read here, so that a file that changed on disk is noticed before it is sent. */
export async function readPdf(file: Blob): Promise<Blob> {
  if (file.type !== "application/pdf") throw new DocumentError("Use the signed PDF file.");
  if (file.size > MAX_PDF_BYTES)
    throw new DocumentError("This PDF is too large. Use a file under 4.4 MB.");
  try {
    return new Blob([await file.arrayBuffer()], { type: "application/pdf" });
  } catch {
    throw new DocumentError("We couldn't read this file. Choose it again.");
  }
}

/** Sends a document with a fresh nonce and a new holder key, and checks the credential. */
async function attest(
  bridge: IssuerResolveResponse,
  vct: typeof VCT.AADHAAR_QR | typeof VCT.MARKSHEET,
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

/** Call only after the holder agreed. */
export async function checkAadhaarQr(
  qr: string,
  bridge: IssuerResolveResponse,
): Promise<CheckedDocument> {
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
    VCT.AADHAAR_QR,
    "aadhaar-qr",
    (proof) => ({ qr, proof, consent: true }) satisfies AttestAadhaarRequest,
  );
}

/** Call only after the holder agreed. */
export const checkMarksheet = (pdf: Blob, bridge: IssuerResolveResponse): Promise<CheckedDocument> =>
  attest(bridge, VCT.MARKSHEET, "marksheet-pdf", (proof) => {
    const form = new FormData();
    form.set("proof", proof);
    form.set("consent", "true");
    // The name on this device can hold a person's name: it is not sent.
    form.set("file", pdf, "marksheet.pdf");
    return form;
  });
