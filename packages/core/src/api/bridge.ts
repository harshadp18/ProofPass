/** Document attestation (SPEC §8.1.9, F-26, F-27). Served only when `ISSUER_KIND=BRIDGE`. */
import { z } from 'zod';
import { B64u43, EvidenceSchema, Iso, TxHash, Uuid, page } from './common';
import { CredentialStatusRequest, CredentialStatusResponse } from './issuer';
import { VCTS_BY_KIND } from '../vct';

export { EvidenceSchema };

/** File limit of `marksheet-pdf`, and of the QR picture the wallet decodes locally (§4.3 rule 1). */
export const MAX_DOCUMENT_BYTES = 5_000_000;

export const VerdictSchema = z.enum([
  'CRYPTO_VERIFIED',
  'TAMPERED_SIGNATURE',
  'UNTRUSTED_OR_UNSIGNED',
]);
export type Verdict = z.infer<typeof VerdictSchema>;
export const AttestReasonSchema = z.enum([
  'OK',
  'LAYOUT_NOT_SUPPORTED',
  'CLAIMS_INCOMPLETE',
  'DIGEST_MISMATCH',
  'BYTES_OUTSIDE_SIGNATURE',
  'BAD_CONTENTS_GAP',
  'BAD_CMS',
  'NOT_SECURE_QR',
  'QR_CORRUPT',
  'UNKNOWN_SIGNER',
  'NO_SIGNATURE',
  'UNSUPPORTED_SIGNATURE',
  'CHAIN_NOT_TRUSTED',
  'SIGNER_NOT_ALLOWLISTED',
  'PDF_ENCRYPTED',
  'PDF_UNREADABLE',
  'AADHAAR_PDF',
]);
export type AttestReason = z.infer<typeof AttestReasonSchema>;

export const AttestNonceRequest = z.object({}).strict();
export const AttestNonceResponse = z.object({ cNonce: B64u43, expiresAt: Iso });
export type AttestNonceResponse = z.infer<typeof AttestNonceResponse>;

export const AttestAadhaarRequest = z
  .object({
    qr: z.string().regex(/^[0-9]{500,7089}$/),
    proof: z.string().max(4096),
    consent: z.literal(true),
  })
  .strict();
export type AttestAadhaarRequest = z.infer<typeof AttestAadhaarRequest>;

/** Multipart text parts; the PDF is part `file`. The bridge finds out which document it is. */
export const AttestMarksheetFields = z
  .object({
    proof: z.string().max(4096),
    consent: z.literal('true'),
  })
  .strict();
export type AttestMarksheetFields = z.infer<typeof AttestMarksheetFields>;

/** F-30: the QR code of a marksheet, when its text is a compact JWS. */
export const AttestSignedQrRequest = z
  .object({
    payload: z.string().max(8192),
    proof: z.string().max(4096),
    consent: z.literal(true),
  })
  .strict();
export type AttestSignedQrRequest = z.infer<typeof AttestSignedQrRequest>;

/** Plain text from an untrusted file: the wallet shows it as text and never as a link. */
export const MAX_DETAIL = 160;

/**
 * When the file was signed and how long the certificate of its signer was valid, as days in India. The
 * day of the signature decides; a certificate that ended later changes nothing (DV-73).
 */
export const SignatureDates = z.object({
  signedOn: z.iso.date().nullable(),
  validFrom: z.iso.date(),
  validTo: z.iso.date(),
  state: z.enum(['VALID', 'EXPIRED_SINCE', 'NOT_VALID_WHEN_SIGNED']),
});
export type SignatureDates = z.infer<typeof SignatureDates>;

/**
 * Why a genuine paper is only a "Signed document" (DV-77): what could not be read, or why it is not
 * more. Codes only, never text of the page.
 */
export const IncompleteSchema = z.enum([
  'PAGE',
  'NAME',
  'BIRTH_DATE',
  'EXPIRY_DATE',
  'DATES',
  'LICENCE_STATUS',
  'LICENCE_NOT_VALID',
  'BOARD',
  'EXAM',
  'YEAR',
  'RESULT',
  'MARKS',
  'UNIVERSITY',
  'DEGREE',
  'AWARD',
  'DETAILS',
]);
export type Incomplete = z.infer<typeof IncompleteSchema>;

/** A rejected document is a 200 with `minted: false`, never an HTTP error. */
export const AttestResponse = z.discriminatedUnion('minted', [
  z.object({
    minted: z.literal(true),
    verdict: z.literal('CRYPTO_VERIFIED'),
    reason: z.literal('OK'),
    evidence: EvidenceSchema,
    signerLabel: z.string().max(160),
    vct: z.string(),
    credentialId: Uuid,
    credential: z.string(),
    expiresAt: Iso,
    signature: SignatureDates.optional(),
    incomplete: z.array(IncompleteSchema).max(8).optional(),
  }),
  z.object({
    minted: z.literal(false),
    verdict: VerdictSchema,
    reason: AttestReasonSchema,
    evidence: EvidenceSchema.nullable(),
    signerLabel: z.string().max(160).nullable(),
    /** The authority that is not known, or the signature format. Never the name of a signer. */
    detail: z.string().max(MAX_DETAIL).optional(),
    /** Only when the certificate was not valid on the day of the signature. */
    signature: SignatureDates.optional(),
  }),
]);
export type AttestResponse = z.infer<typeof AttestResponse>;

export const AttestationState = z.enum(['ISSUED', 'SUSPENDED', 'REVOKED']);
export type AttestationState = z.infer<typeof AttestationState>;
export const AttestationsQuery = z.object({ cursor: Iso.optional() });
/** One `attested_credentials` row. It holds no claim value (D-27). */
export const AttestationItem = z
  .object({
    credentialId: Uuid,
    vct: z.enum(VCTS_BY_KIND.BRIDGE),
    statusIndex: z.number().int().min(0).max(16383),
    state: AttestationState,
    anchorTx: TxHash.nullable(),
    createdAt: Iso,
    expiresAt: Iso,
  })
  .strict();
export const AttestationsResponse = page(AttestationItem);
export type AttestationsResponse = z.infer<typeof AttestationsResponse>;

/** Same body and response as `POST /credentials/:id/status`. */
export const AttestationStatusRequest = CredentialStatusRequest;
export const AttestationStatusResponse = CredentialStatusResponse;
