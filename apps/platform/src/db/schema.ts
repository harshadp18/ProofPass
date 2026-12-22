/**
 * Schema `platform` (SPEC §7.2). Mirrors the DDL exactly. The only holder identifiers are the demo
 * wallet accounts; a request points to one only while it is open (D-09, DV-52).
 */
import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  pgSchema,
  primaryKey,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { PLATFORM_AUDIT_ACTIONS } from "@proofpass/core/api/audit";
import type { ClaimValue, IssuerKind, VerificationCode } from "@proofpass/core";

export const platform = pgSchema("platform");

const ts = (name: string) => timestamp(name, { withTimezone: true });
const createdAt = () => ts("created_at").notNull().defaultNow();
const list = (values: readonly string[]) => sql.raw(values.map((v) => `'${v}'`).join(","));

export const verifiers = platform.table(
  "verifiers",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull(),
    kind: text("kind", { enum: ["ORGANISATION", "SYSTEM"] })
      .notNull()
      .default("ORGANISATION"),
    domain: text("domain").notNull().unique(),
    domainToken: text("domain_token").notNull(),
    domainMethod: text("domain_method", { enum: ["DNS", "HTTP"] }),
    domainVerifiedAt: ts("domain_verified_at"),
    state: text("state", {
      enum: ["PENDING_DOMAIN", "PENDING_APPROVAL", "ACTIVE", "SUSPENDED"],
    }).notNull(),
    createdAt: createdAt(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [
    check("verifiers_kind_check", sql`${t.kind} IN ('ORGANISATION','SYSTEM')`),
    check("verifiers_domain_method_check", sql`${t.domainMethod} IN ('DNS','HTTP')`),
    check(
      "verifiers_state_check",
      sql`${t.state} IN ('PENDING_DOMAIN','PENDING_APPROVAL','ACTIVE','SUSPENDED')`,
    ),
  ],
);

export const users = platform.table(
  "users",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    email: text("email").notNull().unique(),
    passwordHash: text("password_hash").notNull(),
    role: text("role", { enum: ["ADMIN", "VERIFIER"] }).notNull(),
    verifierId: uuid("verifier_id"),
    createdAt: createdAt(),
  },
  (t) => [
    check("users_role_check", sql`${t.role} IN ('ADMIN','VERIFIER')`),
    foreignKey({ name: "users_verifier_fk", columns: [t.verifierId], foreignColumns: [verifiers.id] }),
  ],
);

export const sessions = platform.table(
  "sessions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull().unique(),
    expiresAt: ts("expires_at").notNull(),
    lastSeenAt: ts("last_seen_at").notNull().defaultNow(),
    createdAt: createdAt(),
  },
  (t) => [index("platform_sessions_expires_idx").on(t.expiresAt)],
);

export const auditLog = platform.table(
  "audit_log",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    actorId: uuid("actor_id"),
    action: text("action").notNull(),
    target: text("target"),
    details: jsonb("details").$type<Record<string, unknown>>().notNull().default({}),
    createdAt: createdAt(),
  },
  (t) => [
    check("audit_log_action_check", sql`${t.action} IN (${list(PLATFORM_AUDIT_ACTIONS)})`),
    index("platform_audit_created_idx").on(t.createdAt.desc().nullsFirst()),
  ],
);

export const issuers = platform.table(
  "issuers",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull(),
    origin: text("origin").notNull().unique(),
    metadataUri: text("metadata_uri").notNull(),
    issuerIdHash: text("issuer_id_hash").notNull().unique(),
    controllerAddress: text("controller_address").notNull(),
    initialKid: text("initial_kid").notNull(),
    kind: text("kind").$type<IssuerKind>().notNull(),
    state: text("state", { enum: ["PENDING", "ACTIVE", "SUSPENDED"] }).notNull(),
    registerTx: text("register_tx"),
    createdAt: createdAt(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [
    check("issuers_kind_check", sql`${t.kind} IN ('COLLEGE','EMPLOYER','COMMUNITY','BRIDGE')`),
    check("issuers_state_check", sql`${t.state} IN ('PENDING','ACTIVE','SUSPENDED')`),
  ],
);

export const policies = platform.table(
  "policies",
  {
    id: text("id").notNull(),
    version: integer("version").notNull(),
    purpose: text("purpose").notNull(),
    description: text("description").notNull(),
    vcts: text("vcts").array().notNull(),
    requiredClaims: text("required_claims").array().notNull(),
    optionalClaims: text("optional_claims").array().notNull(),
    forbiddenClaims: text("forbidden_claims").array().notNull(),
    policyHash: text("policy_hash").notNull(),
    active: boolean("active").notNull().default(true),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.id, t.version] }),
    check("policies_vcts_check", sql`cardinality(${t.vcts}) >= 1`),
  ],
);

export interface StoredCheck {
  id: string;
  passed: boolean | null;
}

/** Wallet accounts that verifiers can send a request to. The server never sees the password. */
export const walletAccounts = platform.table("wallet_accounts", {
  id: uuid("id").primaryKey().defaultRandom(),
  email: text("email").notNull().unique(),
  /** `mailboxHash` of a secret that only the wallet can derive. */
  secretHash: text("secret_hash").notNull().unique(),
  issuerOrigin: text("issuer_origin").notNull(),
  createdAt: createdAt(),
});

export const verificationRequests = platform.table(
  "verification_requests",
  {
    id: text("id").primaryKey(),
    verifierId: uuid("verifier_id")
      .notNull()
      .references(() => verifiers.id),
    policyId: text("policy_id").notNull(),
    policyVersion: integer("policy_version").notNull(),
    policyHash: text("policy_hash").notNull(),
    purpose: text("purpose").notNull(),
    vcts: text("vcts").array().notNull(),
    requiredClaims: text("required_claims").array().notNull(),
    optionalClaims: text("optional_claims").array().notNull(),
    nonce: text("nonce"),
    audience: text("audience").notNull(),
    state: text("state", {
      enum: ["PENDING", "VERIFYING", "COMPLETED", "DECLINED", "CANCELLED", "EXPIRED"],
    }).notNull(),
    verifyingUntil: ts("verifying_until"),
    attempts: integer("attempts").notNull().default(0),
    lastErrorCode: text("last_error_code"),
    outcome: text("outcome", { enum: ["VERIFIED", "INCOMPLETE", "REJECTED"] }),
    outcomeCode: text("outcome_code").$type<VerificationCode>(),
    disclosedClaims: jsonb("disclosed_claims").$type<Record<string, ClaimValue>>(),
    issuerName: text("issuer_name"),
    checks: jsonb("checks").$type<StoredCheck[]>(),
    expiresAt: ts("expires_at").notNull(),
    completedAt: ts("completed_at"),
    channel: text("channel", { enum: ["QR", "REDIRECT", "EXTENSION"] })
      .notNull()
      .default("QR"),
    returnUrl: text("return_url"),
    clientState: text("client_state"),
    nonceHash: text("nonce_hash"),
    siteOrigin: text("site_origin"),
    assurance: text("assurance", { enum: ["ISSUED_BY_INSTITUTION", "DOCUMENT_ATTESTED"] }),
    evidence: text("evidence", { enum: ["OFFICIAL", "TEST"] }),
    /** Set only while the request is open, so no history of a holder stays here. */
    walletAccountId: uuid("wallet_account_id").references(() => walletAccounts.id, {
      onDelete: "set null",
    }),
    createdAt: createdAt(),
  },
  (t) => [
    foreignKey({
      name: "verification_requests_policy_fk",
      columns: [t.policyId, t.policyVersion],
      foreignColumns: [policies.id, policies.version],
    }),
    check(
      "verification_requests_state_check",
      sql`${t.state} IN ('PENDING','VERIFYING','COMPLETED','DECLINED','CANCELLED','EXPIRED')`,
    ),
    check(
      "verification_requests_outcome_check",
      sql`${t.outcome} IN ('VERIFIED','INCOMPLETE','REJECTED')`,
    ),
    check(
      "verification_requests_channel_check",
      sql`${t.channel} IN ('QR','REDIRECT','EXTENSION')`,
    ),
    check("verification_requests_nonce_hash_check", sql`${t.nonceHash} ~ '^[0-9a-f]{64}$'`),
    check(
      "verification_requests_assurance_check",
      sql`${t.assurance} IN ('ISSUED_BY_INSTITUTION','DOCUMENT_ATTESTED')`,
    ),
    check("verification_requests_evidence_check", sql`${t.evidence} IN ('OFFICIAL','TEST')`),
    check(
      "verification_requests_extension_check",
      sql`(${t.channel} = 'EXTENSION') = (${t.nonceHash} IS NOT NULL)`,
    ),
    check(
      "verification_requests_redirect_check",
      sql`(${t.channel} = 'REDIRECT') = (${t.returnUrl} IS NOT NULL)`,
    ),
    check(
      "verification_requests_wallet_check",
      sql`${t.walletAccountId} IS NULL OR ${t.state} IN ('PENDING','VERIFYING')`,
    ),
    index("vr_verifier_created_idx").on(t.verifierId, t.createdAt.desc().nullsFirst()),
    index("vr_state_expires_idx").on(t.state, t.expiresAt),
    index("vr_wallet_account_idx").on(t.walletAccountId),
  ],
);

export const EVENT_KINDS = [
  "CREATED",
  "OPENED",
  "SUBMITTED",
  "UNABLE",
  "REJECTED_ATTEMPT",
  "DECLINED",
  "CANCELLED",
  "EXPIRED",
  "COMPLETED",
] as const;

export const verificationEvents = platform.table(
  "verification_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    requestId: text("request_id")
      .notNull()
      .references(() => verificationRequests.id, { onDelete: "cascade" }),
    verifierId: uuid("verifier_id")
      .notNull()
      .references(() => verifiers.id),
    kind: text("kind", { enum: EVENT_KINDS }).notNull(),
    outcome: text("outcome"),
    outcomeCode: text("outcome_code"),
    createdAt: createdAt(),
  },
  (t) => [
    check("verification_events_kind_check", sql`${t.kind} IN (${list(EVENT_KINDS)})`),
    index("ve_request_idx").on(t.requestId),
  ],
);

export const verifierApiKeys = platform.table(
  "verifier_api_keys",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    verifierId: uuid("verifier_id")
      .notNull()
      .references(() => verifiers.id, { onDelete: "cascade" }),
    label: text("label").notNull(),
    keyHash: text("key_hash").notNull().unique(),
    prefix: text("prefix").notNull(),
    createdAt: createdAt(),
    lastUsedAt: ts("last_used_at"),
    revokedAt: ts("revoked_at"),
  },
  (t) => [index("vak_verifier_idx").on(t.verifierId)],
);

export const rateLimits = platform.table(
  "rate_limits",
  {
    key: text("key").notNull(),
    windowStart: ts("window_start").notNull(),
    count: integer("count").notNull(),
  },
  (t) => [primaryKey({ columns: [t.key, t.windowStart] })],
);
