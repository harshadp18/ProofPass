import { z } from 'zod';
import {
  B64u43,
  ClaimRecord,
  Email,
  Empty,
  Id22,
  Iso,
  IsoDate,
  NamedOrigin,
  Password,
  TxHash,
  Uuid,
} from './common';
import { IssuerKindSchema, VCT, VctIdSchema } from '../vct';

/* ---------- 8.1.1 Auth ---------- */
export const LoginRequest = z.object({ email: Email, password: Password });
export type LoginRequest = z.infer<typeof LoginRequest>;
export const MeResponse = z.object({ email: Email });
export type MeResponse = z.infer<typeof MeResponse>;

/* ---------- 8.1.2 Members and credentials ---------- */
export const CredentialState = z.enum([
  'OFFERED',
  'ISSUED',
  'REVOKED',
  'SUSPENDED',
  'OFFER_EXPIRED',
  'LOCKED',
]);
export type CredentialState = z.infer<typeof CredentialState>;
export const OfferChannel = z.enum(['DIGITAL', 'DIRECT', 'PAPER']);
export type OfferChannel = z.infer<typeof OfferChannel>;
export const OfferState = z.enum(['OPEN', 'REDEEMED', 'EXPIRED', 'LOCKED', 'CANCELLED']);
export type OfferState = z.infer<typeof OfferState>;
export const RevocationReason = z.enum([
  'LEFT_ORGANISATION',
  'ISSUED_IN_ERROR',
  'REPLACED',
  'OTHER',
]);
export type RevocationReason = z.infer<typeof RevocationReason>;

export const MembersQuery = z.object({ q: z.string().max(100).optional() });
export const MemberItem = z.object({
  id: Uuid,
  memberRef: z.string(),
  displayName: z.string(),
  active: z.boolean(),
  attributes: z.record(z.string(), z.unknown()),
  walletLinked: z.boolean(),
  semesters: z.array(z.number().int().min(1).max(8)),
});
export const MembersResponse = z.object({
  kind: IssuerKindSchema,
  members: z.array(MemberItem).max(50),
});
export type MembersResponse = z.infer<typeof MembersResponse>;

export const CredentialsQuery = z.object({
  state: CredentialState.optional(),
  cursor: Iso.optional(),
});
export const CredentialListItem = z.object({
  id: Uuid,
  member: z.object({ memberRef: z.string(), displayName: z.string() }),
  vct: VctIdSchema,
  state: CredentialState,
  channel: OfferChannel,
  issuedAt: Iso.nullable(),
  expiresAt: Iso.nullable(),
});
export const CredentialsResponse = z.object({
  items: z.array(CredentialListItem),
  nextCursor: Iso.nullable(),
});
export type CredentialsResponse = z.infer<typeof CredentialsResponse>;

export const CredentialDetailResponse = z.object({
  id: Uuid,
  member: z.object({ memberRef: z.string(), displayName: z.string() }),
  vct: VctIdSchema,
  claims: ClaimRecord,
  state: CredentialState,
  channel: OfferChannel,
  statusIdx: z.number().int().min(0).max(16383),
  issuedAt: Iso.nullable(),
  expiresAt: Iso.nullable(),
  revokedAt: Iso.nullable(),
  revocationReason: RevocationReason.nullable(),
  /** `issuer.credentials.anchor_tx` of this credential (P-2), never the list's value. */
  anchorTx: TxHash.nullable(),
  offer: z.object({ id: Id22, state: OfferState, expiresAt: Iso, docId: Id22.nullable() }),
});
export type CredentialDetailResponse = z.infer<typeof CredentialDetailResponse>;

export const CreateOfferRequest = z
  .object({
    memberId: Uuid,
    vct: VctIdSchema,
    semester: z.number().int().min(1).max(8).optional(),
    channel: OfferChannel,
  })
  .refine((v) => (v.vct === VCT.SEMESTER_RESULT) === (v.semester !== undefined), {
    message: 'semester is required if and only if vct is semester-result',
    path: ['semester'],
  });
export type CreateOfferRequest = z.infer<typeof CreateOfferRequest>;
export const CreateOfferResponse = z.object({
  offerId: Id22,
  credentialId: Uuid,
  channel: OfferChannel,
  expiresAt: Iso,
  offerUrl: z.string().optional(),
  docId: Id22.optional(),
  /** PAPER only, shown once, `XXXX-XXXX`. */
  claimCode: z
    .string()
    .regex(/^[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}$/)
    .optional(),
});
export type CreateOfferResponse = z.infer<typeof CreateOfferResponse>;

export const CredentialStatusRequest = z
  .object({
    action: z.enum(['REVOKE', 'SUSPEND', 'REINSTATE']),
    reason: RevocationReason.optional(),
  })
  .refine((v) => v.action !== 'REVOKE' || v.reason !== undefined, {
    message: 'reason is required for REVOKE',
    path: ['reason'],
  });
export type CredentialStatusRequest = z.infer<typeof CredentialStatusRequest>;
export const CredentialStatusResponse = z.object({
  state: CredentialState,
  statusListVersion: z.number().int().nonnegative(),
  /** Set from this change's anchor tx (P-2); null when no anchor was sent. */
  anchorTx: TxHash.nullable(),
});
export type CredentialStatusResponse = z.infer<typeof CredentialStatusResponse>;

export const CertificateRequest = z.object({ claimCode: z.string().min(8).max(9) });

/* ---------- 8.1.3 Keys ---------- */
export const KeyState = z.enum(['PENDING', 'ACTIVE', 'RETIRED', 'COMPROMISED']);
export const KeyItem = z.object({
  kid: z.string(),
  state: KeyState,
  isCurrent: z.boolean(),
  createdAt: Iso,
  retiredAt: Iso.nullable(),
  onchainAddTx: TxHash.nullable(),
  onchainRetireTx: TxHash.nullable(),
});
export const KeysResponse = z.object({ keys: z.array(KeyItem) });
export type KeysResponse = z.infer<typeof KeysResponse>;
export const RotateKeyRequest = Empty;
/** `retireTx` is null and `retirePending` true when §9.19 step 4 failed (P-6). */
export const RotateKeyResponse = z.object({
  newKid: z.string(),
  addTx: TxHash,
  retireTx: z.string().nullable(),
  retirePending: z.boolean().optional(),
});
export type RotateKeyResponse = z.infer<typeof RotateKeyResponse>;
export const RetireKeyRequest = Empty;
export const KeyTxResponse = z.object({ kid: z.string(), tx: TxHash });
export const MarkCompromisedRequest = z.object({ confirm: z.literal('COMPROMISED') });

/* ---------- 8.1.4 Wallet-facing offer endpoints ---------- */
/** Headers: `x-offer-code` (DIGITAL, PAPER) or `x-mailbox-secret` (DIRECT, base64url, 43 chars). */
export const OfferCodeHeader = z.string().min(8).max(64);
export const MailboxSecretHeader = B64u43;
export const OfferPreviewResponse = z.object({
  issuer: NamedOrigin,
  vct: VctIdSchema,
  vctDisplayName: z.string(),
  claimNames: z.array(z.string()),
  expiresAt: Iso,
});
export type OfferPreviewResponse = z.infer<typeof OfferPreviewResponse>;
export const OfferNonceResponse = z.object({ cNonce: B64u43, expiresAt: Iso });
export type OfferNonceResponse = z.infer<typeof OfferNonceResponse>;
export const RedeemRequest = z.object({ proof: z.string().min(1).max(4096) });
export type RedeemRequest = z.infer<typeof RedeemRequest>;
export const RedeemResponse = z.object({
  credential: z.string(),
  vct: VctIdSchema,
  expiresAt: Iso,
});
export type RedeemResponse = z.infer<typeof RedeemResponse>;

/* ---------- 8.1.5 Paper channel ---------- */
export const DocState = z.enum([
  'UNCLAIMED',
  'CLAIMED',
  'REVOKED',
  'SUSPENDED',
  'EXPIRED',
  'LOCKED',
]);
export type DocState = z.infer<typeof DocState>;
export const DocStatusResponse = z.object({
  docId: Id22,
  issuer: NamedOrigin,
  vctDisplayName: z.string(),
  issuedOn: IsoDate,
  state: DocState,
});
export type DocStatusResponse = z.infer<typeof DocStatusResponse>;
export const DocClaimCodeRequest = z.object({ claimCode: z.string().min(8).max(9) });
export const DocDetailsResponse = z.object({
  claims: ClaimRecord,
  memberDisplayName: z.string(),
  memberRef: z.string(),
  state: DocState,
});
export type DocDetailsResponse = z.infer<typeof DocDetailsResponse>;
export const DocClaimResponse = z.object({ offerId: Id22, iss: z.string() });
export type DocClaimResponse = z.infer<typeof DocClaimResponse>;

/* ---------- 8.1.8 Wallet mailbox ---------- */
export const InboxLinkRequest = z.object({ proof: z.string().min(1).max(4096) });
export type InboxLinkRequest = z.infer<typeof InboxLinkRequest>;
/** Payload of the `pp-inbox-link+jwt` proof. `mbx = base64url(sha256(mailboxSecret))`. */
export const InboxLinkProofPayload = z.object({
  aud: z.string(),
  iat: z.number().int(),
  mbx: B64u43,
});
export const InboxItem = z.object({
  offerId: Id22,
  vct: VctIdSchema,
  vctDisplayName: z.string(),
  claimNames: z.array(z.string()),
  createdAt: Iso,
  expiresAt: Iso,
});
export const InboxResponse = z.object({ issuer: NamedOrigin, items: z.array(InboxItem).max(20) });
export type InboxResponse = z.infer<typeof InboxResponse>;

/* ---------- 8.1.7 Internal ---------- */
export const DemoResetRequest = z.object({ confirm: z.literal('RESET DEMO') });
export const IssuerKindResponse = z.object({ kind: IssuerKindSchema });

/* ---------- Audit actions (P-6): must equal the CHECK constraint in §7.1 ---------- */
export const ISSUER_AUDIT_ACTIONS = [
  'OFFER_CREATED',
  'OFFER_CANCELLED',
  'CERTIFICATE_GENERATED',
  'CREDENTIAL_REVOKED',
  'CREDENTIAL_SUSPENDED',
  'CREDENTIAL_REINSTATED',
  'KEY_GENERATED',
  'KEY_ROTATED',
  'KEY_RETIRED',
  'KEY_MARKED_COMPROMISED',
  'DEMO_RESET',
  'HOUSEKEEPING',
] as const;
export type IssuerAuditAction = (typeof ISSUER_AUDIT_ACTIONS)[number];
