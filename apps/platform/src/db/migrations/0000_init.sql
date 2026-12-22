CREATE SCHEMA IF NOT EXISTS "platform";
--> statement-breakpoint
CREATE TABLE "platform"."audit_log" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"actor_id" uuid,
	"action" text NOT NULL,
	"target" text,
	"details" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "audit_log_action_check" CHECK ("platform"."audit_log"."action" IN ('LOGIN','ISSUER_REGISTERED','ISSUER_SUSPENDED','ISSUER_REACTIVATED','VERIFIER_APPROVED','VERIFIER_SUSPENDED','VERIFIER_DOMAIN_VERIFIED','CONTROLLER_CHANGED','KEY_MARKED_COMPROMISED','API_KEY_CREATED','API_KEY_REVOKED','EXTENSION_REQUEST_CREATED','EXTENSION_RECEIPT_ISSUED','DEMO_RESET','HOUSEKEEPING'))
);
--> statement-breakpoint
CREATE TABLE "platform"."issuers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"origin" text NOT NULL,
	"metadata_uri" text NOT NULL,
	"issuer_id_hash" text NOT NULL,
	"controller_address" text NOT NULL,
	"initial_kid" text NOT NULL,
	"kind" text NOT NULL,
	"state" text NOT NULL,
	"register_tx" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "issuers_origin_unique" UNIQUE("origin"),
	CONSTRAINT "issuers_issuer_id_hash_unique" UNIQUE("issuer_id_hash"),
	CONSTRAINT "issuers_kind_check" CHECK ("platform"."issuers"."kind" IN ('COLLEGE','EMPLOYER','COMMUNITY','BRIDGE')),
	CONSTRAINT "issuers_state_check" CHECK ("platform"."issuers"."state" IN ('PENDING','ACTIVE','SUSPENDED'))
);
--> statement-breakpoint
CREATE TABLE "platform"."policies" (
	"id" text NOT NULL,
	"version" integer NOT NULL,
	"purpose" text NOT NULL,
	"description" text NOT NULL,
	"vcts" text[] NOT NULL,
	"required_claims" text[] NOT NULL,
	"optional_claims" text[] NOT NULL,
	"forbidden_claims" text[] NOT NULL,
	"policy_hash" text NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "policies_id_version_pk" PRIMARY KEY("id","version"),
	CONSTRAINT "policies_vcts_check" CHECK (cardinality("platform"."policies"."vcts") >= 1)
);
--> statement-breakpoint
CREATE TABLE "platform"."rate_limits" (
	"key" text NOT NULL,
	"window_start" timestamp with time zone NOT NULL,
	"count" integer NOT NULL,
	CONSTRAINT "rate_limits_key_window_start_pk" PRIMARY KEY("key","window_start")
);
--> statement-breakpoint
CREATE TABLE "platform"."sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"token_hash" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sessions_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE "platform"."users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" text NOT NULL,
	"password_hash" text NOT NULL,
	"role" text NOT NULL,
	"verifier_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_email_unique" UNIQUE("email"),
	CONSTRAINT "users_role_check" CHECK ("platform"."users"."role" IN ('ADMIN','VERIFIER'))
);
--> statement-breakpoint
CREATE TABLE "platform"."verification_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"request_id" text NOT NULL,
	"verifier_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"outcome" text,
	"outcome_code" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "verification_events_kind_check" CHECK ("platform"."verification_events"."kind" IN ('CREATED','OPENED','SUBMITTED','UNABLE','REJECTED_ATTEMPT','DECLINED','CANCELLED','EXPIRED','COMPLETED'))
);
--> statement-breakpoint
CREATE TABLE "platform"."verification_requests" (
	"id" text PRIMARY KEY NOT NULL,
	"verifier_id" uuid NOT NULL,
	"policy_id" text NOT NULL,
	"policy_version" integer NOT NULL,
	"policy_hash" text NOT NULL,
	"purpose" text NOT NULL,
	"vcts" text[] NOT NULL,
	"required_claims" text[] NOT NULL,
	"optional_claims" text[] NOT NULL,
	"nonce" text,
	"audience" text NOT NULL,
	"state" text NOT NULL,
	"verifying_until" timestamp with time zone,
	"attempts" integer DEFAULT 0 NOT NULL,
	"last_error_code" text,
	"outcome" text,
	"outcome_code" text,
	"disclosed_claims" jsonb,
	"issuer_name" text,
	"checks" jsonb,
	"expires_at" timestamp with time zone NOT NULL,
	"completed_at" timestamp with time zone,
	"channel" text DEFAULT 'QR' NOT NULL,
	"return_url" text,
	"client_state" text,
	"nonce_hash" text,
	"site_origin" text,
	"assurance" text,
	"evidence" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "verification_requests_state_check" CHECK ("platform"."verification_requests"."state" IN ('PENDING','VERIFYING','COMPLETED','DECLINED','CANCELLED','EXPIRED')),
	CONSTRAINT "verification_requests_outcome_check" CHECK ("platform"."verification_requests"."outcome" IN ('VERIFIED','INCOMPLETE','REJECTED')),
	CONSTRAINT "verification_requests_channel_check" CHECK ("platform"."verification_requests"."channel" IN ('QR','REDIRECT','EXTENSION')),
	CONSTRAINT "verification_requests_nonce_hash_check" CHECK ("platform"."verification_requests"."nonce_hash" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "verification_requests_assurance_check" CHECK ("platform"."verification_requests"."assurance" IN ('ISSUED_BY_INSTITUTION','DOCUMENT_ATTESTED')),
	CONSTRAINT "verification_requests_evidence_check" CHECK ("platform"."verification_requests"."evidence" IN ('OFFICIAL','TEST')),
	CONSTRAINT "verification_requests_extension_check" CHECK (("platform"."verification_requests"."channel" = 'EXTENSION') = ("platform"."verification_requests"."nonce_hash" IS NOT NULL)),
	CONSTRAINT "verification_requests_redirect_check" CHECK (("platform"."verification_requests"."channel" = 'REDIRECT') = ("platform"."verification_requests"."return_url" IS NOT NULL))
);
--> statement-breakpoint
CREATE TABLE "platform"."verifier_api_keys" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"verifier_id" uuid NOT NULL,
	"label" text NOT NULL,
	"key_hash" text NOT NULL,
	"prefix" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_used_at" timestamp with time zone,
	"revoked_at" timestamp with time zone,
	CONSTRAINT "verifier_api_keys_key_hash_unique" UNIQUE("key_hash")
);
--> statement-breakpoint
CREATE TABLE "platform"."verifiers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"kind" text DEFAULT 'ORGANISATION' NOT NULL,
	"domain" text NOT NULL,
	"domain_token" text NOT NULL,
	"domain_method" text,
	"domain_verified_at" timestamp with time zone,
	"state" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "verifiers_domain_unique" UNIQUE("domain"),
	CONSTRAINT "verifiers_kind_check" CHECK ("platform"."verifiers"."kind" IN ('ORGANISATION','SYSTEM')),
	CONSTRAINT "verifiers_domain_method_check" CHECK ("platform"."verifiers"."domain_method" IN ('DNS','HTTP')),
	CONSTRAINT "verifiers_state_check" CHECK ("platform"."verifiers"."state" IN ('PENDING_DOMAIN','PENDING_APPROVAL','ACTIVE','SUSPENDED'))
);
--> statement-breakpoint
ALTER TABLE "platform"."sessions" ADD CONSTRAINT "sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "platform"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "platform"."users" ADD CONSTRAINT "users_verifier_fk" FOREIGN KEY ("verifier_id") REFERENCES "platform"."verifiers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "platform"."verification_events" ADD CONSTRAINT "verification_events_request_id_verification_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "platform"."verification_requests"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "platform"."verification_events" ADD CONSTRAINT "verification_events_verifier_id_verifiers_id_fk" FOREIGN KEY ("verifier_id") REFERENCES "platform"."verifiers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "platform"."verification_requests" ADD CONSTRAINT "verification_requests_verifier_id_verifiers_id_fk" FOREIGN KEY ("verifier_id") REFERENCES "platform"."verifiers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "platform"."verification_requests" ADD CONSTRAINT "verification_requests_policy_fk" FOREIGN KEY ("policy_id","policy_version") REFERENCES "platform"."policies"("id","version") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "platform"."verifier_api_keys" ADD CONSTRAINT "verifier_api_keys_verifier_id_verifiers_id_fk" FOREIGN KEY ("verifier_id") REFERENCES "platform"."verifiers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "platform_audit_created_idx" ON "platform"."audit_log" USING btree ("created_at" DESC NULLS FIRST);--> statement-breakpoint
CREATE INDEX "platform_sessions_expires_idx" ON "platform"."sessions" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "ve_request_idx" ON "platform"."verification_events" USING btree ("request_id");--> statement-breakpoint
CREATE INDEX "vr_verifier_created_idx" ON "platform"."verification_requests" USING btree ("verifier_id","created_at" DESC NULLS FIRST);--> statement-breakpoint
CREATE INDEX "vr_state_expires_idx" ON "platform"."verification_requests" USING btree ("state","expires_at");--> statement-breakpoint
CREATE INDEX "vak_verifier_idx" ON "platform"."verifier_api_keys" USING btree ("verifier_id");--> statement-breakpoint
-- The audit log is append-only for the runtime role (SPEC 7.1, 7.2).
REVOKE UPDATE, DELETE ON "platform"."audit_log" FROM pp_platform;
