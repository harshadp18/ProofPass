CREATE TABLE "platform"."holder_sessions" (
	"token_hash" text PRIMARY KEY NOT NULL,
	"vault_id" uuid NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "platform"."holder_vault_history" (
	"vault_id" uuid NOT NULL,
	"version" bigint NOT NULL,
	"iv" text NOT NULL,
	"ciphertext" text NOT NULL,
	"saved_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "holder_vault_history_vault_id_version_pk" PRIMARY KEY("vault_id","version")
);
--> statement-breakpoint
CREATE TABLE "platform"."holder_vaults" (
	"vault_id" uuid PRIMARY KEY NOT NULL,
	"username_hash" text NOT NULL,
	"suite" integer NOT NULL,
	"salt" text NOT NULL,
	"auth_hash" text NOT NULL,
	"key_epoch" integer DEFAULT 1 NOT NULL,
	"wrapped_iv" text NOT NULL,
	"wrapped_key" text NOT NULL,
	"version" bigint DEFAULT 1 NOT NULL,
	"iv" text NOT NULL,
	"ciphertext" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "holder_vaults_username_hash_unique" UNIQUE("username_hash"),
	CONSTRAINT "holder_vaults_suite_check" CHECK ("platform"."holder_vaults"."suite" = 1),
	CONSTRAINT "holder_vaults_salt_check" CHECK (length("platform"."holder_vaults"."salt") = 22),
	CONSTRAINT "holder_vaults_auth_hash_check" CHECK (length("platform"."holder_vaults"."auth_hash") = 64),
	CONSTRAINT "holder_vaults_wrapped_iv_check" CHECK (length("platform"."holder_vaults"."wrapped_iv") = 16),
	CONSTRAINT "holder_vaults_wrapped_key_check" CHECK (length("platform"."holder_vaults"."wrapped_key") = 64),
	CONSTRAINT "holder_vaults_iv_check" CHECK (length("platform"."holder_vaults"."iv") = 16),
	CONSTRAINT "holder_vaults_ciphertext_check" CHECK (length("platform"."holder_vaults"."ciphertext") <= 2796203)
);
--> statement-breakpoint
ALTER TABLE "platform"."holder_sessions" ADD CONSTRAINT "holder_sessions_vault_id_holder_vaults_vault_id_fk" FOREIGN KEY ("vault_id") REFERENCES "platform"."holder_vaults"("vault_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "platform"."holder_vault_history" ADD CONSTRAINT "holder_vault_history_vault_id_holder_vaults_vault_id_fk" FOREIGN KEY ("vault_id") REFERENCES "platform"."holder_vaults"("vault_id") ON DELETE cascade ON UPDATE no action;