CREATE SCHEMA IF NOT EXISTS "issuer";
--> statement-breakpoint
CREATE TABLE "issuer"."admins" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" text NOT NULL,
	"password_hash" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "admins_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "issuer"."attested_credentials" (
	"credential_id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"vct" text NOT NULL,
	"status_index" integer NOT NULL,
	"state" text NOT NULL,
	"anchor_tx" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"revoked_at" timestamp with time zone,
	CONSTRAINT "attested_credentials_status_index_unique" UNIQUE("status_index"),
	CONSTRAINT "attested_credentials_vct_check" CHECK ("issuer"."attested_credentials"."vct" IN ('urn:proofpass:verified-id:aadhaar-qr:1','urn:proofpass:academic:marksheet:1')),
	CONSTRAINT "attested_credentials_status_index_check" CHECK ("issuer"."attested_credentials"."status_index" BETWEEN 0 AND 16383),
	CONSTRAINT "attested_credentials_state_check" CHECK ("issuer"."attested_credentials"."state" IN ('ISSUED','SUSPENDED','REVOKED'))
);
--> statement-breakpoint
CREATE TABLE "issuer"."audit_log" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"actor_id" uuid,
	"action" text NOT NULL,
	"target" text,
	"details" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "audit_log_action_check" CHECK ("issuer"."audit_log"."action" IN ('LOGIN','OFFER_CREATED','OFFER_CANCELLED','CERTIFICATE_GENERATED','CREDENTIAL_REVOKED','CREDENTIAL_SUSPENDED','CREDENTIAL_REINSTATED','KEY_GENERATED','KEY_ROTATED','KEY_RETIRED','KEY_MARKED_COMPROMISED','DOCUMENT_ATTESTED','DOCUMENT_REJECTED','DEMO_RESET','HOUSEKEEPING'))
);
--> statement-breakpoint
CREATE TABLE "issuer"."credentials" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"member_id" uuid NOT NULL,
	"vct" text NOT NULL,
	"claims" jsonb NOT NULL,
	"semester" integer,
	"status_list_id" uuid NOT NULL,
	"status_idx" integer NOT NULL,
	"state" text NOT NULL,
	"channel" text NOT NULL,
	"holder_thumbprint" text,
	"issued_at" timestamp with time zone,
	"expires_at" timestamp with time zone,
	"revoked_at" timestamp with time zone,
	"revocation_reason" text,
	"anchor_tx" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "credentials_status_list_id_status_idx_key" UNIQUE("status_list_id","status_idx"),
	CONSTRAINT "credentials_vct_check" CHECK ("issuer"."credentials"."vct" IN ('urn:proofpass:vct:student-enrolment:v1','urn:proofpass:vct:semester-result:v1','urn:proofpass:vct:degree:v1','urn:proofpass:vct:employment:v1','urn:proofpass:vct:membership:v1')),
	CONSTRAINT "credentials_status_idx_check" CHECK ("issuer"."credentials"."status_idx" BETWEEN 0 AND 16383),
	CONSTRAINT "credentials_state_check" CHECK ("issuer"."credentials"."state" IN ('OFFERED','ISSUED','REVOKED','SUSPENDED','OFFER_EXPIRED','LOCKED')),
	CONSTRAINT "credentials_channel_check" CHECK ("issuer"."credentials"."channel" IN ('DIGITAL','DIRECT','PAPER')),
	CONSTRAINT "credentials_revocation_reason_check" CHECK ("issuer"."credentials"."revocation_reason" IN ('LEFT_ORGANISATION','ISSUED_IN_ERROR','REPLACED','OTHER'))
);
--> statement-breakpoint
CREATE TABLE "issuer"."members" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"member_ref" text NOT NULL,
	"display_name" text NOT NULL,
	"birth_date" date NOT NULL,
	"active" boolean NOT NULL,
	"attributes" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "members_member_ref_unique" UNIQUE("member_ref")
);
--> statement-breakpoint
CREATE TABLE "issuer"."offers" (
	"id" text PRIMARY KEY NOT NULL,
	"credential_id" uuid NOT NULL,
	"channel" text NOT NULL,
	"code_hash" text,
	"doc_id" text,
	"state" text NOT NULL,
	"failed_attempts" integer DEFAULT 0 NOT NULL,
	"c_nonce" text,
	"c_nonce_expires_at" timestamp with time zone,
	"expires_at" timestamp with time zone NOT NULL,
	"redeemed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "offers_credential_id_unique" UNIQUE("credential_id"),
	CONSTRAINT "offers_doc_id_unique" UNIQUE("doc_id"),
	CONSTRAINT "offers_channel_check" CHECK ("issuer"."offers"."channel" IN ('DIGITAL','DIRECT','PAPER')),
	CONSTRAINT "offers_state_check" CHECK ("issuer"."offers"."state" IN ('OPEN','REDEEMED','EXPIRED','LOCKED','CANCELLED')),
	CONSTRAINT "offers_doc_check" CHECK (("issuer"."offers"."channel" = 'PAPER') = ("issuer"."offers"."doc_id" IS NOT NULL)),
	CONSTRAINT "offers_code_check" CHECK (("issuer"."offers"."channel" = 'DIRECT') = ("issuer"."offers"."code_hash" IS NULL))
);
--> statement-breakpoint
CREATE TABLE "issuer"."rate_limits" (
	"key" text NOT NULL,
	"window_start" timestamp with time zone NOT NULL,
	"count" integer NOT NULL,
	CONSTRAINT "rate_limits_key_window_start_pk" PRIMARY KEY("key","window_start")
);
--> statement-breakpoint
CREATE TABLE "issuer"."semester_results" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"member_id" uuid NOT NULL,
	"semester" integer NOT NULL,
	"result" text NOT NULL,
	"sgpa" numeric(4, 2) NOT NULL,
	"academic_year" text NOT NULL,
	CONSTRAINT "semester_results_member_id_semester_key" UNIQUE("member_id","semester"),
	CONSTRAINT "semester_results_semester_check" CHECK ("issuer"."semester_results"."semester" BETWEEN 1 AND 8),
	CONSTRAINT "semester_results_result_check" CHECK ("issuer"."semester_results"."result" IN ('PASS','FAIL')),
	CONSTRAINT "semester_results_sgpa_check" CHECK ("issuer"."semester_results"."sgpa" BETWEEN 0 AND 10),
	CONSTRAINT "semester_results_academic_year_check" CHECK ("issuer"."semester_results"."academic_year" ~ '^\d{4}-\d{2}$')
);
--> statement-breakpoint
CREATE TABLE "issuer"."sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"admin_id" uuid NOT NULL,
	"token_hash" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sessions_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE "issuer"."signing_keys" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"kid" text NOT NULL,
	"public_jwk" jsonb NOT NULL,
	"private_jwk_encrypted" text NOT NULL,
	"state" text NOT NULL,
	"is_current" boolean DEFAULT false NOT NULL,
	"onchain_add_tx" text,
	"onchain_retire_tx" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"retired_at" timestamp with time zone,
	CONSTRAINT "signing_keys_kid_unique" UNIQUE("kid"),
	CONSTRAINT "signing_keys_state_check" CHECK ("issuer"."signing_keys"."state" IN ('PENDING','ACTIVE','RETIRED','COMPROMISED'))
);
--> statement-breakpoint
CREATE TABLE "issuer"."status_lists" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"uri" text NOT NULL,
	"bits" integer DEFAULT 2 NOT NULL,
	"size" integer DEFAULT 16384 NOT NULL,
	"bytes" "bytea" NOT NULL,
	"version" bigint DEFAULT 1 NOT NULL,
	"token" text NOT NULL,
	"token_exp" timestamp with time zone NOT NULL,
	"anchor_tx" text,
	"anchored_version" bigint,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "status_lists_uri_unique" UNIQUE("uri"),
	CONSTRAINT "status_lists_bits_check" CHECK ("issuer"."status_lists"."bits" = 2),
	CONSTRAINT "status_lists_size_check" CHECK ("issuer"."status_lists"."size" = 16384)
);
--> statement-breakpoint
CREATE TABLE "issuer"."wallet_links" (
	"secret_hash" text PRIMARY KEY NOT NULL,
	"member_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_seen_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "issuer"."credentials" ADD CONSTRAINT "credentials_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "issuer"."members"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "issuer"."credentials" ADD CONSTRAINT "credentials_status_list_id_status_lists_id_fk" FOREIGN KEY ("status_list_id") REFERENCES "issuer"."status_lists"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "issuer"."offers" ADD CONSTRAINT "offers_credential_id_credentials_id_fk" FOREIGN KEY ("credential_id") REFERENCES "issuer"."credentials"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "issuer"."semester_results" ADD CONSTRAINT "semester_results_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "issuer"."members"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "issuer"."sessions" ADD CONSTRAINT "sessions_admin_id_admins_id_fk" FOREIGN KEY ("admin_id") REFERENCES "issuer"."admins"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "issuer"."wallet_links" ADD CONSTRAINT "wallet_links_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "issuer"."members"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "attested_created_idx" ON "issuer"."attested_credentials" USING btree ("created_at" DESC NULLS FIRST);--> statement-breakpoint
CREATE INDEX "issuer_audit_created_idx" ON "issuer"."audit_log" USING btree ("created_at" DESC NULLS FIRST);--> statement-breakpoint
CREATE INDEX "credentials_member_idx" ON "issuer"."credentials" USING btree ("member_id");--> statement-breakpoint
CREATE INDEX "credentials_holder_idx" ON "issuer"."credentials" USING btree ("holder_thumbprint");--> statement-breakpoint
CREATE INDEX "credentials_state_idx" ON "issuer"."credentials" USING btree ("state");--> statement-breakpoint
CREATE INDEX "offers_state_expires_idx" ON "issuer"."offers" USING btree ("state","expires_at");--> statement-breakpoint
CREATE INDEX "sessions_expires_idx" ON "issuer"."sessions" USING btree ("expires_at");--> statement-breakpoint
CREATE UNIQUE INDEX "signing_keys_one_current" ON "issuer"."signing_keys" USING btree ("is_current") WHERE "issuer"."signing_keys"."is_current";--> statement-breakpoint
CREATE INDEX "wallet_links_member_idx" ON "issuer"."wallet_links" USING btree ("member_id");--> statement-breakpoint
-- The audit log is append-only for the runtime role (SPEC 7.1, 7.2).
REVOKE UPDATE, DELETE ON "issuer"."audit_log" FROM pp_issuer;
