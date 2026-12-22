CREATE TABLE "platform"."wallet_accounts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" text NOT NULL,
	"secret_hash" text NOT NULL,
	"issuer_origin" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "wallet_accounts_email_unique" UNIQUE("email"),
	CONSTRAINT "wallet_accounts_secret_hash_unique" UNIQUE("secret_hash")
);
--> statement-breakpoint
ALTER TABLE "platform"."verification_requests" ADD COLUMN "wallet_account_id" uuid;--> statement-breakpoint
ALTER TABLE "platform"."verification_requests" ADD CONSTRAINT "verification_requests_wallet_account_id_wallet_accounts_id_fk" FOREIGN KEY ("wallet_account_id") REFERENCES "platform"."wallet_accounts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "vr_wallet_account_idx" ON "platform"."verification_requests" USING btree ("wallet_account_id");--> statement-breakpoint
ALTER TABLE "platform"."verification_requests" ADD CONSTRAINT "verification_requests_wallet_check" CHECK ("platform"."verification_requests"."wallet_account_id" IS NULL OR "platform"."verification_requests"."state" IN ('PENDING','VERIFYING'));