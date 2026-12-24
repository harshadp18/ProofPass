import { z } from 'zod';

/** 16 random bytes, base64url, 22 chars (requestId, offerId, docId). */
export const Id22 = z.string().regex(/^[A-Za-z0-9_-]{22}$/);
/** 32 random bytes, base64url, 43 chars (nonces, mailbox secret, `mbx`). */
export const B64u43 = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
/** ISO 8601 UTC, e.g. 2026-12-21T10:00:00.000Z. */
export const Iso = z.iso.datetime();
export const IsoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
export const Uuid = z.uuid();
export const EvmAddress = z.string().regex(/^0x[0-9a-fA-F]{40}$/);
export const TxHash = z.string().regex(/^0x[0-9a-fA-F]{64}$/);

export const ClaimValue = z.union([z.string(), z.number(), z.boolean()]);
export type ClaimValue = z.infer<typeof ClaimValue>;
export const ClaimRecord = z.record(z.string(), ClaimValue);

export const Password = z.string().min(12).max(128);
export const Email = z.email();
/** A new platform or issuer admin. The access code comes from the operator of the deployment. */
export const OperatorSignupRequest = z.object({
  email: Email,
  password: Password,
  accessCode: z.string().min(1).max(200),
});
export type OperatorSignupRequest = z.infer<typeof OperatorSignupRequest>;
export const Empty = z.object({}).strict();

export const NamedOrigin = z.object({ name: z.string(), origin: z.string() });

/** D-30: was the document checked against official or test trust anchors (`pp_evidence`). */
export const EvidenceSchema = z.enum(['OFFICIAL', 'TEST']);
export type Evidence = z.infer<typeof EvidenceSchema>;
export const AssuranceSchema = z.enum(['ISSUED_BY_INSTITUTION', 'DOCUMENT_ATTESTED']);
export type Assurance = z.infer<typeof AssuranceSchema>;

/** Cursor pagination response helper. */
export const page = <T extends z.ZodType>(item: T) =>
  z.object({ items: z.array(item), nextCursor: Iso.nullable() });

/** State, channel and final outcome of a verification request; also part of a receipt (§5.15). */
export const RequestState = z.enum([
  'PENDING',
  'VERIFYING',
  'COMPLETED',
  'DECLINED',
  'CANCELLED',
  'EXPIRED',
]);
export type RequestState = z.infer<typeof RequestState>;
export const RequestChannel = z.enum(['QR', 'REDIRECT', 'EXTENSION']);
export type RequestChannel = z.infer<typeof RequestChannel>;
export const FinalOutcome = z.enum(['VERIFIED', 'INCOMPLETE', 'REJECTED']);
