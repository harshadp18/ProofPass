/** Schema `issuer` (SPEC §7.1). Mirrors the DDL exactly. */
import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  customType,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgSchema,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { ISSUER_AUDIT_ACTIONS } from "@proofpass/core/api/audit";
import { VCTS_BY_KIND } from "@proofpass/core/vct";
import type { JWK } from "jose";

export const issuer = pgSchema("issuer");

const bytea = customType<{ data: Uint8Array; driverData: Uint8Array }>({
  dataType: () => "bytea",
});
const ts = (name: string) => timestamp(name, { withTimezone: true });
const createdAt = () => ts("created_at").notNull().defaultNow();
const list = (values: readonly string[]) => sql.raw(values.map((v) => `'${v}'`).join(","));

export const admins = issuer.table("admins", {
  id: uuid("id").primaryKey().defaultRandom(),
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  createdAt: createdAt(),
});

export const sessions = issuer.table(
  "sessions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    adminId: uuid("admin_id")
      .notNull()
      .references(() => admins.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull().unique(),
    expiresAt: ts("expires_at").notNull(),
    lastSeenAt: ts("last_seen_at").notNull().defaultNow(),
    createdAt: createdAt(),
  },
  (t) => [index("sessions_expires_idx").on(t.expiresAt)],
);

export const auditLog = issuer.table(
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
    check("audit_log_action_check", sql`${t.action} IN (${list(ISSUER_AUDIT_ACTIONS)})`),
    index("issuer_audit_created_idx").on(t.createdAt.desc().nullsFirst()),
  ],
);

export const signingKeys = issuer.table(
  "signing_keys",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    kid: text("kid").notNull().unique(),
    publicJwk: jsonb("public_jwk").$type<JWK>().notNull(),
    privateJwkEncrypted: text("private_jwk_encrypted").notNull(),
    state: text("state", { enum: ["PENDING", "ACTIVE", "RETIRED", "COMPROMISED"] }).notNull(),
    isCurrent: boolean("is_current").notNull().default(false),
    onchainAddTx: text("onchain_add_tx"),
    onchainRetireTx: text("onchain_retire_tx"),
    createdAt: createdAt(),
    retiredAt: ts("retired_at"),
  },
  (t) => [
    check("signing_keys_state_check", sql`${t.state} IN ('PENDING','ACTIVE','RETIRED','COMPROMISED')`),
    uniqueIndex("signing_keys_one_current").on(t.isCurrent).where(sql`${t.isCurrent}`),
  ],
);

export const members = issuer.table("members", {
  id: uuid("id").primaryKey().defaultRandom(),
  memberRef: text("member_ref").notNull().unique(),
  displayName: text("display_name").notNull(),
  /** Used only to compute ageOver18/ageOver21 at issuance (D-20). Never leaves the server. */
  birthDate: date("birth_date", { mode: "string" }).notNull(),
  active: boolean("active").notNull(),
  attributes: jsonb("attributes").$type<Record<string, unknown>>().notNull(),
  createdAt: createdAt(),
});

export const semesterResults = issuer.table(
  "semester_results",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    memberId: uuid("member_id")
      .notNull()
      .references(() => members.id, { onDelete: "cascade" }),
    semester: integer("semester").notNull(),
    result: text("result", { enum: ["PASS", "FAIL"] }).notNull(),
    sgpa: numeric("sgpa", { precision: 4, scale: 2 }).notNull(),
    academicYear: text("academic_year").notNull(),
  },
  (t) => [
    unique("semester_results_member_id_semester_key").on(t.memberId, t.semester),
    check("semester_results_semester_check", sql`${t.semester} BETWEEN 1 AND 8`),
    check("semester_results_result_check", sql`${t.result} IN ('PASS','FAIL')`),
    check("semester_results_sgpa_check", sql`${t.sgpa} BETWEEN 0 AND 10`),
    check("semester_results_academic_year_check", sql`${t.academicYear} ~ '^\\d{4}-\\d{2}$'`),
  ],
);

export const statusLists = issuer.table(
  "status_lists",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    uri: text("uri").notNull().unique(),
    bits: integer("bits").notNull().default(2),
    size: integer("size").notNull().default(16384),
    bytes: bytea("bytes").notNull(),
    version: bigint("version", { mode: "number" }).notNull().default(1),
    token: text("token").notNull(),
    tokenExp: ts("token_exp").notNull(),
    anchorTx: text("anchor_tx"),
    anchoredVersion: bigint("anchored_version", { mode: "number" }),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [
    check("status_lists_bits_check", sql`${t.bits} = 2`),
    check("status_lists_size_check", sql`${t.size} = 16384`),
  ],
);

export const credentials = issuer.table(
  "credentials",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    memberId: uuid("member_id")
      .notNull()
      .references(() => members.id, { onDelete: "restrict" }),
    vct: text("vct").notNull(),
    claims: jsonb("claims").$type<Record<string, string | number | boolean>>().notNull(),
    semester: integer("semester"),
    statusListId: uuid("status_list_id")
      .notNull()
      .references(() => statusLists.id),
    statusIdx: integer("status_idx").notNull(),
    state: text("state", {
      enum: ["OFFERED", "ISSUED", "REVOKED", "SUSPENDED", "OFFER_EXPIRED", "LOCKED"],
    }).notNull(),
    channel: text("channel", { enum: ["DIGITAL", "DIRECT", "PAPER"] }).notNull(),
    holderThumbprint: text("holder_thumbprint"),
    issuedAt: ts("issued_at"),
    expiresAt: ts("expires_at"),
    revokedAt: ts("revoked_at"),
    revocationReason: text("revocation_reason", {
      enum: ["LEFT_ORGANISATION", "ISSUED_IN_ERROR", "REPLACED", "OTHER"],
    }),
    anchorTx: text("anchor_tx"),
    createdAt: createdAt(),
  },
  (t) => [
    unique("credentials_status_list_id_status_idx_key").on(t.statusListId, t.statusIdx),
    check(
      "credentials_vct_check",
      sql`${t.vct} IN ('urn:proofpass:vct:student-enrolment:v1','urn:proofpass:vct:semester-result:v1','urn:proofpass:vct:degree:v1','urn:proofpass:vct:employment:v1','urn:proofpass:vct:membership:v1')`,
    ),
    check("credentials_status_idx_check", sql`${t.statusIdx} BETWEEN 0 AND 16383`),
    check(
      "credentials_state_check",
      sql`${t.state} IN ('OFFERED','ISSUED','REVOKED','SUSPENDED','OFFER_EXPIRED','LOCKED')`,
    ),
    check("credentials_channel_check", sql`${t.channel} IN ('DIGITAL','DIRECT','PAPER')`),
    check(
      "credentials_revocation_reason_check",
      sql`${t.revocationReason} IN ('LEFT_ORGANISATION','ISSUED_IN_ERROR','REPLACED','OTHER')`,
    ),
    index("credentials_member_idx").on(t.memberId),
    index("credentials_holder_idx").on(t.holderThumbprint),
    index("credentials_state_idx").on(t.state),
  ],
);

export const offers = issuer.table(
  "offers",
  {
    id: text("id").primaryKey(),
    credentialId: uuid("credential_id")
      .notNull()
      .unique()
      .references(() => credentials.id, { onDelete: "cascade" }),
    channel: text("channel", { enum: ["DIGITAL", "DIRECT", "PAPER"] }).notNull(),
    codeHash: text("code_hash"),
    docId: text("doc_id").unique(),
    state: text("state", {
      enum: ["OPEN", "REDEEMED", "EXPIRED", "LOCKED", "CANCELLED"],
    }).notNull(),
    failedAttempts: integer("failed_attempts").notNull().default(0),
    cNonce: text("c_nonce"),
    cNonceExpiresAt: ts("c_nonce_expires_at"),
    expiresAt: ts("expires_at").notNull(),
    redeemedAt: ts("redeemed_at"),
    createdAt: createdAt(),
  },
  (t) => [
    check("offers_channel_check", sql`${t.channel} IN ('DIGITAL','DIRECT','PAPER')`),
    check(
      "offers_state_check",
      sql`${t.state} IN ('OPEN','REDEEMED','EXPIRED','LOCKED','CANCELLED')`,
    ),
    check("offers_doc_check", sql`(${t.channel} = 'PAPER') = (${t.docId} IS NOT NULL)`),
    check("offers_code_check", sql`(${t.channel} = 'DIRECT') = (${t.codeHash} IS NULL)`),
    index("offers_state_expires_idx").on(t.state, t.expiresAt),
  ],
);

export const walletLinks = issuer.table(
  "wallet_links",
  {
    secretHash: text("secret_hash").primaryKey(),
    memberId: uuid("member_id")
      .notNull()
      .references(() => members.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
    lastSeenAt: ts("last_seen_at"),
  },
  (t) => [index("wallet_links_member_idx").on(t.memberId)],
);

/** BRIDGE only (D-27). No claim value, ever. Never add a column. */
export const attestedCredentials = issuer.table(
  "attested_credentials",
  {
    credentialId: uuid("credential_id").primaryKey().defaultRandom(),
    vct: text("vct").notNull(),
    statusIndex: integer("status_index").notNull().unique(),
    state: text("state", { enum: ["ISSUED", "SUSPENDED", "REVOKED"] }).notNull(),
    anchorTx: text("anchor_tx"),
    createdAt: createdAt(),
    expiresAt: ts("expires_at").notNull(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
    revokedAt: ts("revoked_at"),
  },
  (t) => [
    check(
      "attested_credentials_vct_check",
      sql`${t.vct} IN (${list(VCTS_BY_KIND.BRIDGE)})`,
    ),
    check("attested_credentials_status_index_check", sql`${t.statusIndex} BETWEEN 0 AND 16383`),
    check("attested_credentials_state_check", sql`${t.state} IN ('ISSUED','SUSPENDED','REVOKED')`),
    index("attested_created_idx").on(t.createdAt.desc().nullsFirst()),
  ],
);

export const rateLimits = issuer.table(
  "rate_limits",
  {
    key: text("key").notNull(),
    windowStart: ts("window_start").notNull(),
    count: integer("count").notNull(),
  },
  (t) => [primaryKey({ columns: [t.key, t.windowStart] })],
);
