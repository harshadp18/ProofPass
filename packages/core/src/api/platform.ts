import { z } from 'zod';
import { ClaimValue, Email, EvmAddress, Id22, Iso, Password, TxHash, Uuid } from './common';
import { IssuerKindSchema, VctIdSchema } from '../vct';
import { OutcomeSchema, VerificationCodeSchema } from '../outcome';

/* ---------- 8.2.1 Auth ---------- */
export const LoginRequest = z.object({ email: Email, password: Password });
export const UserRole = z.enum(['ADMIN', 'VERIFIER']);
export const VerifierState = z.enum(['PENDING_DOMAIN', 'PENDING_APPROVAL', 'ACTIVE', 'SUSPENDED']);
export type VerifierState = z.infer<typeof VerifierState>;

export const DomainChallenge = z.object({
  dnsName: z.string(),
  dnsValue: z.string().regex(/^proofpass-verify=.+$/),
  httpUrl: z.string(),
  httpBody: z.string().regex(/^proofpass-verify=.+$/),
});
export type DomainChallenge = z.infer<typeof DomainChallenge>;

/** `challenge` is present exactly when `verifier.state === 'PENDING_DOMAIN'` (P-5). */
export const MeResponse = z
  .object({
    email: Email,
    role: UserRole,
    verifier: z
      .object({ id: Uuid, name: z.string(), domain: z.string(), state: VerifierState })
      .optional(),
    challenge: DomainChallenge.optional(),
  })
  .refine((v) => (v.verifier?.state === 'PENDING_DOMAIN') === (v.challenge !== undefined), {
    message: 'challenge must be present exactly when verifier.state is PENDING_DOMAIN',
    path: ['challenge'],
  });
export type MeResponse = z.infer<typeof MeResponse>;

/* ---------- 8.2.2 Issuer resolution ---------- */
export const IssuerResolveQuery = z.object({ origin: z.url() });
export const IssuerResolveResponse = z.object({
  origin: z.string(),
  name: z.string(),
  kind: IssuerKindSchema,
  state: z.enum(['ACTIVE', 'SUSPENDED']),
});
export type IssuerResolveResponse = z.infer<typeof IssuerResolveResponse>;

/* ---------- 8.2.3 Admin ---------- */
const IssuerRow = z.object({
  id: Uuid,
  name: z.string(),
  origin: z.string(),
  kind: IssuerKindSchema,
  state: z.enum(['PENDING', 'ACTIVE', 'SUSPENDED']),
  controllerAddress: EvmAddress,
  initialKid: z.string(),
  registerTx: TxHash.nullable(),
});
export const AdminIssuersResponse = z.object({ items: z.array(IssuerRow) });
export const IssuerPreviewRequest = z.object({ origin: z.url() });
export const IssuerPreviewResponse = z.object({
  origin: z.string(),
  metadataUri: z.string(),
  issuerName: z.string().nullable(),
  keys: z.array(
    z.object({ kid: z.string(), thumbprintBytes32: z.string().regex(/^0x[0-9a-f]{64}$/) }),
  ),
});
export const RegisterIssuerRequest = z.object({
  name: z.string().min(1).max(120),
  origin: z.url(),
  kind: IssuerKindSchema,
  controllerAddress: EvmAddress,
  initialKid: z.string().min(1),
});
export type RegisterIssuerRequest = z.infer<typeof RegisterIssuerRequest>;
export const RegisterIssuerResponse = z.object({
  id: Uuid,
  state: z.literal('ACTIVE'),
  registerTx: TxHash,
});
export const IssuerStateRequest = z.object({ active: z.boolean() });
export const IssuerStateResponse = z.object({ state: z.enum(['ACTIVE', 'SUSPENDED']), tx: TxHash });

export const AdminVerifiersQuery = z.object({ state: VerifierState.optional() });
export const AdminVerifiersResponse = z.object({
  items: z.array(
    z.object({
      id: Uuid,
      name: z.string(),
      domain: z.string(),
      state: VerifierState,
      domainMethod: z.enum(['DNS', 'HTTP']).nullable(),
      domainVerifiedAt: Iso.nullable(),
      createdAt: Iso,
    }),
  ),
});
export const VerifierApproveResponse = z.object({ state: z.literal('ACTIVE') });
export const VerifierSuspendResponse = z.object({ state: z.literal('SUSPENDED') });
export const AdminDemoResetRequest = z.object({ confirm: z.literal('RESET DEMO') });

/* ---------- 8.2.4 Verifier onboarding and requests ---------- */
export const VerifierSignupRequest = z.object({
  orgName: z.string().min(2).max(120),
  domain: z.string().min(1).max(253),
  email: Email,
  password: Password,
});
export const VerifierSignupResponse = z.object({
  verifierId: Uuid,
  state: z.literal('PENDING_DOMAIN'),
  challenge: DomainChallenge,
});
export const VerifyDomainRequest = z.object({ method: z.enum(['DNS', 'HTTP']) });
export const VerifyDomainResponse = z.object({
  state: z.literal('PENDING_APPROVAL'),
  domainVerifiedAt: Iso,
});

export const PolicyJson = z.object({
  id: z.string(),
  version: z.number().int().positive(),
  purpose: z.string(),
  description: z.string(),
  vcts: z.array(VctIdSchema).min(1),
  vctDisplayNames: z.array(z.string()),
  requiredClaims: z.array(z.string()).min(1),
  optionalClaims: z.array(z.string()),
  forbiddenClaims: z.array(z.string()),
  policyHash: z.string().regex(/^[0-9a-f]{64}$/),
});
export type PolicyJson = z.infer<typeof PolicyJson>;
export const PoliciesResponse = z.object({ items: z.array(PolicyJson) });
export const PolicyQuery = z.object({ version: z.coerce.number().int().positive() });
export const PolicyValidateRequest = z.object({
  policyId: z.string(),
  requestedClaims: z.array(z.string()),
});
export const PolicyValidateResponse = z.object({
  ok: z.boolean(),
  required: z.array(z.string()),
  allowedOptional: z.array(z.string()),
  forbiddenRequested: z.array(z.string()),
  unknownRequested: z.array(z.string()),
  missingRequired: z.array(z.string()),
});

export const CreateRequestBody = z.object({
  policyId: z.string().min(1),
  optionalClaims: z.array(z.string()),
});
export type CreateRequestBody = z.infer<typeof CreateRequestBody>;
export const CreateRequestResponse = z.object({
  requestId: Id22,
  walletUrl: z.string(),
  expiresAt: Iso,
  vcts: z.array(VctIdSchema),
  requiredClaims: z.array(z.string()),
  optionalClaims: z.array(z.string()),
  purpose: z.string(),
});
export type CreateRequestResponse = z.infer<typeof CreateRequestResponse>;

export const RequestState = z.enum([
  'PENDING',
  'VERIFYING',
  'COMPLETED',
  'DECLINED',
  'CANCELLED',
  'EXPIRED',
]);
export type RequestState = z.infer<typeof RequestState>;
export const FinalOutcome = z.enum(['VERIFIED', 'INCOMPLETE', 'REJECTED']);
/**
 * `disclosedClaims` holds exactly what the holder disclosed. `ageOver18: false` is a VERIFIED
 * outcome with `{ ageOver18: false }`; the verifier or partner enforces the boolean (P-4).
 */
export const DisclosedClaims = z.record(z.string(), ClaimValue);
export const VerifierRequestResponse = z.object({
  id: Id22,
  state: RequestState,
  outcome: FinalOutcome.nullable(),
  outcomeCode: VerificationCodeSchema.nullable(),
  lastErrorCode: z.string().nullable(),
  attempts: z.number().int().nonnegative(),
  disclosedClaims: DisclosedClaims,
  issuerName: z.string().nullable(),
  assurance: z.literal('ISSUED_BY_INSTITUTION').nullable(),
  checks: z.array(z.object({ id: z.string(), label: z.string(), passed: z.boolean() })),
  purpose: z.string(),
  requiredClaims: z.array(z.string()),
  optionalClaims: z.array(z.string()),
  expiresAt: Iso,
  completedAt: Iso.nullable(),
});
export type VerifierRequestResponse = z.infer<typeof VerifierRequestResponse>;

export const HistoryQuery = z.object({ cursor: Iso.optional() });
export const HistoryResponse = z.object({
  items: z.array(
    z.object({
      id: Id22,
      createdAt: Iso,
      purpose: z.string(),
      state: RequestState,
      outcome: FinalOutcome.nullable(),
      outcomeCode: VerificationCodeSchema.nullable(),
      disclosedClaimNames: z.array(z.string()),
    }),
  ),
  nextCursor: Iso.nullable(),
});

/** Verifier API keys (F-25). Key format: `pp_sk_` + 43 base64url chars (49 total). */
export const ApiKeyString = z.string().regex(/^pp_sk_[A-Za-z0-9_-]{43}$/);
export const ApiKeysResponse = z.object({
  items: z.array(
    z.object({
      id: Uuid,
      label: z.string(),
      prefix: z.string().length(10),
      createdAt: Iso,
      lastUsedAt: Iso.nullable(),
      revokedAt: Iso.nullable(),
    }),
  ),
});
export const CreateApiKeyRequest = z.object({ label: z.string().min(1).max(60) });
export const CreateApiKeyResponse = z.object({
  id: Uuid,
  label: z.string(),
  prefix: z.string().length(10),
  key: ApiKeyString,
});

/* ---------- 8.2.5 Wallet-facing request endpoints ---------- */
export const WalletRequestResponse = z.object({
  requestId: Id22,
  state: z.enum(['PENDING', 'VERIFYING']),
  verifier: z.object({
    id: Uuid,
    name: z.string(),
    domain: z.string(),
    domainVerified: z.boolean(),
    state: VerifierState,
  }),
  purpose: z.string(),
  policy: z.object({
    id: z.string(),
    version: z.number().int().positive(),
    policyHash: z.string(),
  }),
  vcts: z.array(VctIdSchema),
  requiredClaims: z.array(z.string()),
  optionalClaims: z.array(z.string()),
  nonce: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
  audience: z.string(),
  responseUri: z.string(),
  expiresAt: Iso,
});
export type WalletRequestResponse = z.infer<typeof WalletRequestResponse>;
export const PresentationRequest = z.object({ presentation: z.string().min(1).max(32768) });
export type PresentationRequest = z.infer<typeof PresentationRequest>;
export const PresentationResponse = z.object({
  outcome: OutcomeSchema,
  code: VerificationCodeSchema,
  retryAllowed: z.boolean(),
  verifierName: z.string(),
  disclosedClaimNames: z.array(z.string()),
});
export type PresentationResponse = z.infer<typeof PresentationResponse>;
export const DeclineRequest = z.object({}).strict();

/* ---------- Audit actions (P-6): must equal the CHECK constraint in §7.2 ---------- */
export const PLATFORM_AUDIT_ACTIONS = [
  'ISSUER_REGISTERED',
  'ISSUER_SUSPENDED',
  'ISSUER_REACTIVATED',
  'VERIFIER_APPROVED',
  'VERIFIER_SUSPENDED',
  'VERIFIER_DOMAIN_VERIFIED',
  'CONTROLLER_CHANGED',
  'KEY_MARKED_COMPROMISED',
  'API_KEY_CREATED',
  'API_KEY_REVOKED',
  'DEMO_RESET',
] as const;
export type PlatformAuditAction = (typeof PLATFORM_AUDIT_ACTIONS)[number];
