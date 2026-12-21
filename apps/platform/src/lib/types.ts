import { z } from "zod";

export const IssuerKindSchema = z.enum(["COLLEGE", "EMPLOYER", "COMMUNITY"]);
export type IssuerKind = z.infer<typeof IssuerKindSchema>;

export const CredentialTypeSchema = z.enum([
  "StudentEnrolment",
  "Degree",
  "SemesterResult",
  "Employment",
  "Membership",
]);
export type CredentialType = z.infer<typeof CredentialTypeSchema>;

export const CredentialSourceSchema = z.enum([
  "DIGITAL",
  "DIRECT",
  "PAPER_CLAIMED",
]);
export type CredentialSource = z.infer<typeof CredentialSourceSchema>;

export const ClaimKeySchema = z.enum([
  "currentStudent",
  "institutionName",
  "programme",
  "academicYear",
  "degreeAwarded",
  "graduationYear",
  "semester",
  "cgpa",
  "examPassed",
  "activeEmployee",
  "employerName",
  "roleTitle",
  "department",
  "activeMember",
  "communityName",
  "membershipTier",
  "ageOver18",
  "ageOver21",
]);
export type ClaimKey = z.infer<typeof ClaimKeySchema>;

export const ClaimValueSchema = z.union([z.string(), z.boolean(), z.number()]);
export type ClaimValue = z.infer<typeof ClaimValueSchema>;

export const StoredCredentialSchema = z.object({
  id: z.string().min(1),
  type: CredentialTypeSchema,
  title: z.string().min(1),
  issuerName: z.string().min(1),
  issuerOrigin: z.string().min(1),
  issuerKind: IssuerKindSchema,
  kid: z.string().min(1),
  statusIndex: z.number().int().nonnegative(),
  issuedAt: z.string(),
  expiresAt: z.string(),
  addedAt: z.string(),
  source: CredentialSourceSchema,
  holderRef: z.string().min(1),
  claims: z.record(z.string(), ClaimValueSchema),
  sdJwtDigest: z.string().min(1),
});
export type StoredCredential = z.infer<typeof StoredCredentialSchema>;

export const OpenRequestSchema = z.object({
  requestId: z.string().min(1),
  verifierName: z.string().min(1),
  verifierDomain: z.string().min(1),
  purposeLabel: z.string().min(1),
  policyId: z.string().min(1),
  openedAt: z.string(),
  expiresAt: z.string(),
});
export type OpenRequest = z.infer<typeof OpenRequestSchema>;

export const VaultPlainV1Schema = z.object({
  v: z.literal(1),
  credentials: z.array(StoredCredentialSchema),
});

export const VaultPlainV2Schema = z.object({
  v: z.literal(2),
  username: z.string().optional(),
  mailboxes: z.record(z.string(), z.string()),
  openRequests: z.array(OpenRequestSchema),
  credentials: z.array(StoredCredentialSchema),
});
export type VaultPlain = z.infer<typeof VaultPlainV2Schema>;

export const OutcomeSchema = z.enum([
  "VERIFIED",
  "INCOMPLETE",
  "EXPIRED",
  "REJECTED",
  "CANCELLED",
  "REQUEST_EXPIRED",
  "DECLINED",
  "UNABLE_TO_VERIFY",
]);
export type Outcome = z.infer<typeof OutcomeSchema>;

export const ReceiptSchema = z.object({
  id: z.string().min(1),
  verifierName: z.string().min(1),
  verifierDomain: z.string().min(1),
  purposeLabel: z.string().min(1),
  sharedClaims: z.array(z.string()),
  outcome: OutcomeSchema,
  timestamp: z.string(),
  credentialTitle: z.string().optional(),
});
export type Receipt = z.infer<typeof ReceiptSchema>;

export const PolicyIdSchema = z.enum([
  "student-discount",
  "internship-eligibility",
  "college-event",
  "exam-pass-check",
  "age-over-18",
  "age-over-21",
  "degree-check",
  "employment-check",
  "member-access",
]);
export type PolicyId = z.infer<typeof PolicyIdSchema>;

export interface PolicyDefinition {
  id: PolicyId;
  title: string;
  description: string;
  acceptsTypes: CredentialType[];
  acceptsLabel: string;
  requiredClaims: ClaimKey[];
  optionalClaims: ClaimKey[];
  forbiddenClaims: ClaimKey[];
  ttlSeconds: number;
}

export const DirectOfferSchema = z.object({
  id: z.string().min(1),
  issuerName: z.string().min(1),
  issuerOrigin: z.string().min(1),
  issuerKind: IssuerKindSchema,
  credentialType: CredentialTypeSchema,
  title: z.string().min(1),
  provableClaims: z.array(ClaimKeySchema),
  createdAt: z.string(),
  expiresAt: z.string(),
  source: z.enum(["DIGITAL", "DIRECT"]),
  directId: z.string().optional(),
  sampleClaims: z.record(z.string(), ClaimValueSchema),
});
export type DirectOffer = z.infer<typeof DirectOfferSchema>;

export const PendingOfferSessionSchema = z.object({
  offerId: z.string().min(1),
  code: z.string().optional(),
  issuerOrigin: z.string().min(1),
  issuerName: z.string().min(1),
  directId: z.string().optional(),
});
export type PendingOfferSession = z.infer<typeof PendingOfferSessionSchema>;

export const VerifierRequestInfoSchema = z.object({
  requestId: z.string().min(1),
  verifierName: z.string().min(1),
  verifierDomain: z.string().min(1),
  verifierVerified: z.boolean(),
  policyId: PolicyIdSchema,
  purposeLabel: z.string().min(1),
  requiredClaims: z.array(ClaimKeySchema),
  optionalClaims: z.array(ClaimKeySchema),
  forbiddenClaims: z.array(ClaimKeySchema),
  acceptsTypes: z.array(CredentialTypeSchema),
  expiresAt: z.string(),
  state: z.enum([
    "PENDING",
    "VERIFYING",
    "COMPLETED",
    "EXPIRED",
    "ALREADY_USED",
    "BUSY",
  ]),
});
export type VerifierRequestInfo = z.infer<typeof VerifierRequestInfoSchema>;

export const CheckStatusSchema = z.enum(["PASSED", "FAILED", "NOT_REACHED"]);
export type CheckStatus = z.infer<typeof CheckStatusSchema>;

export const CheckRowSchema = z.object({
  index: z.string(),
  label: z.string(),
  status: CheckStatusSchema,
  detail: z.string().optional(),
});
export type CheckRow = z.infer<typeof CheckRowSchema>;

export const VerificationResultSchema = z.object({
  requestId: z.string(),
  outcome: OutcomeSchema,
  assurance: z.string(),
  verifierName: z.string(),
  verifierDomain: z.string(),
  policyId: PolicyIdSchema,
  purposeLabel: z.string(),
  credentialTitle: z.string(),
  issuerName: z.string(),
  issuerKind: IssuerKindSchema,
  disclosedClaims: z.array(
    z.object({
      key: z.string(),
      label: z.string(),
      value: z.string(),
      required: z.boolean(),
    }),
  ),
  checks: z.array(CheckRowSchema),
  ageOver18: z.boolean().optional(),
  ageOver21: z.boolean().optional(),
  completedAt: z.string(),
  txHash: z.string().optional(),
});
export type VerificationResult = z.infer<typeof VerificationResultSchema>;

export const VerifierAccountSchema = z.object({
  id: z.string(),
  name: z.string(),
  domain: z.string(),
  email: z.string(),
  state: z.enum(["PENDING_DOMAIN", "PENDING_APPROVAL", "ACTIVE", "SUSPENDED"]),
  domainVerifiedAt: z.string().nullable(),
  createdAt: z.string(),
});
export type VerifierAccount = z.infer<typeof VerifierAccountSchema>;

export const IssuerRecordSchema = z.object({
  id: z.string(),
  name: z.string(),
  origin: z.string(),
  kind: IssuerKindSchema,
  state: z.enum(["ACTIVE", "SUSPENDED"]),
  controller: z.string(),
  kid: z.string(),
  txHash: z.string(),
  registeredAt: z.string(),
});
export type IssuerRecord = z.infer<typeof IssuerRecordSchema>;

export const ApiKeyRecordSchema = z.object({
  id: z.string(),
  name: z.string(),
  prefix: z.string(),
  allowedPolicies: z.array(PolicyIdSchema),
  createdAt: z.string(),
  lastUsedAt: z.string().nullable(),
  revoked: z.boolean(),
});
export type ApiKeyRecord = z.infer<typeof ApiKeyRecordSchema>;

export const CLAIM_LABELS: Record<ClaimKey, string> = {
  currentStudent: "Current student",
  institutionName: "Institution name",
  programme: "Programme",
  academicYear: "Academic year",
  degreeAwarded: "Degree awarded",
  graduationYear: "Graduation year",
  semester: "Semester",
  cgpa: "CGPA",
  examPassed: "Exam passed",
  activeEmployee: "Active employee",
  employerName: "Employer name",
  roleTitle: "Role title",
  department: "Department",
  activeMember: "Active member",
  communityName: "Community name",
  membershipTier: "Membership tier",
  ageOver18: "Over 18",
  ageOver21: "Over 21",
};

export const CREDENTIAL_TYPE_LABELS: Record<CredentialType, string> = {
  StudentEnrolment: "Student enrolment",
  Degree: "Degree",
  SemesterResult: "Semester result",
  Employment: "Employment",
  Membership: "Membership",
};

export const SOURCE_LABELS: Record<CredentialSource, string> = {
  DIGITAL: "Digital",
  DIRECT: "Sent to your wallet",
  PAPER_CLAIMED: "Claimed from printed copy",
};

export function formatShortDate(iso: string): string {
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return "—";
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(new Date(ms));
}

export function formatDateTime(iso: string): string {
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return "—";
  const date = new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(new Date(ms));
  const time = new Intl.DateTimeFormat("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date(ms));
  return `${date} · ${time}`;
}

export function isCredentialExpired(expiresAt: string): boolean {
  const ms = Date.parse(expiresAt);
  if (Number.isNaN(ms)) return false;
  return ms <= Date.now();
}
