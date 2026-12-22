/**
 * Documents checked by the Document Bridge (SPEC §9.26). A picture is decoded in this browser and
 * never leaves it; only the digits of the QR code go to the bridge, after the holder agreed.
 */
import { createPopJwt, generateP256 } from "@proofpass/core";
import {
  AttestAadhaarRequest,
  AttestNonceResponse,
  AttestResponse,
  MAX_DOCUMENT_BYTES,
  type AttestReason,
  type Verdict,
} from "@proofpass/core/api/bridge";
import type { IssuerResolveResponse } from "@proofpass/core/api/platform";
import { VCT } from "@proofpass/core/vct";
import { apiFetch } from "@/lib/api-client";
import { checkCredential, InvalidCredentialError } from "./offers";
import type { VaultCredential } from "./vault";

/** Not set: the document screens have no bridge and are not offered. */
export const BRIDGE_ORIGIN = process.env.NEXT_PUBLIC_BRIDGE_ORIGIN || null;
export const hasDemoFixtures = process.env.NEXT_PUBLIC_DEMO_FIXTURES === "true";

export const QR_IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp"];

/** Test documents of `packages/attest/scripts/gen-fixtures.ts`. */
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

/** The reasons an Aadhaar QR code can have. */
const REASON_TEXT: Partial<Record<AttestReason, string>> = {
  OK: "The digital signature is genuine and matches the content.",
  CLAIMS_INCOMPLETE:
    "The signature is genuine, but a field we need is missing or unclear. Nothing was issued.",
  DIGEST_MISMATCH: "A trusted signature is there, but it does not match the content.",
  NOT_SECURE_QR: "This is not an Aadhaar Secure QR code.",
  QR_CORRUPT: "The data in the QR code is damaged. Try a sharper picture of the original.",
  UNKNOWN_SIGNER: "The code was signed by a key that ProofPass does not trust.",
};
export const reasonText = (reason: AttestReason): string => REASON_TEXT[reason] ?? "";

/** A message for the holder. */
export class DocumentError extends Error {}

const UNREADABLE =
  "We couldn't read a QR code. Crop the picture to the QR code and use an image at least 800 px wide.";

/** Text of the QR code in a picture. */
export async function readQrImage(file: Blob): Promise<string> {
  if (file.type === "application/pdf")
    throw new DocumentError("Open the PDF and upload a screenshot of the QR code.");
  if (!QR_IMAGE_TYPES.includes(file.type))
    throw new DocumentError("Use a PNG, JPEG or WebP picture.");
  if (file.size > MAX_DOCUMENT_BYTES)
    throw new DocumentError("This picture is too large. Use a picture under 5 MB.");
  const { default: QrScanner } = await import("qr-scanner");
  try {
    return (await QrScanner.scanImage(file, { returnDetailedScanResult: true })).data;
  } catch {
    throw new DocumentError(UNREADABLE);
  }
}

export type CheckedDocument =
  | { minted: true; result: Extract<AttestResponse, { minted: true }>; credential: VaultCredential }
  | { minted: false; result: Extract<AttestResponse, { minted: false }> };

/** Call only after the holder agreed. A repeated call gets a new nonce and a new holder key. */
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
  const result = await apiFetch(`${url}/aadhaar-qr`, {
    method: "POST",
    body: { qr, proof, consent: true } satisfies AttestAadhaarRequest,
    schema: AttestResponse,
  });
  if (!result.minted) return { minted: false, result };

  const { claims, expiresAt, evidence } = await checkCredential(
    result.credential,
    bridge.origin,
    VCT.AADHAAR_QR,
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
      vct: VCT.AADHAAR_QR,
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
