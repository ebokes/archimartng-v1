CREATE TABLE "marketplace_account_closure_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" uuid NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"requested_at" timestamp with time zone DEFAULT now() NOT NULL,
	"decided_at" timestamp with time zone,
	"decided_by_admin_id" uuid,
	"decision_reason" text,
	CONSTRAINT "marketplace_closure_request_status_valid" CHECK ("marketplace_account_closure_requests"."status" IN ('pending', 'approved', 'declined')),
	CONSTRAINT "marketplace_closure_request_decision_attribution" CHECK (("marketplace_account_closure_requests"."status" = 'pending' AND "marketplace_account_closure_requests"."decided_at" IS NULL AND "marketplace_account_closure_requests"."decided_by_admin_id" IS NULL AND "marketplace_account_closure_requests"."decision_reason" IS NULL) OR ("marketplace_account_closure_requests"."status" <> 'pending' AND "marketplace_account_closure_requests"."decided_at" IS NOT NULL AND "marketplace_account_closure_requests"."decided_by_admin_id" IS NOT NULL AND "marketplace_account_closure_requests"."decision_reason" IS NOT NULL AND length(btrim("marketplace_account_closure_requests"."decision_reason")) > 0))
);
--> statement-breakpoint
CREATE TABLE "professional_profile_dispute_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" uuid NOT NULL,
	"profile_id" uuid NOT NULL,
	"actor_admin_id" uuid NOT NULL,
	"action" text NOT NULL,
	"reason" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "professional_dispute_event_action_valid" CHECK ("professional_profile_dispute_events"."action" IN ('hold_opened', 'hold_released')),
	CONSTRAINT "professional_dispute_event_reason_nonblank" CHECK (length(btrim("professional_profile_dispute_events"."reason")) > 0)
);
--> statement-breakpoint
ALTER TABLE "marketplace_account_events" DROP CONSTRAINT "marketplace_account_events_action_valid";--> statement-breakpoint
ALTER TABLE "professional_accounts" ADD COLUMN "ownership_dispute_opened_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "professional_accounts" ADD COLUMN "ownership_dispute_opened_by_admin_id" uuid;--> statement-breakpoint
ALTER TABLE "marketplace_account_closure_requests" ADD CONSTRAINT "marketplace_account_closure_requests_account_id_marketplace_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."marketplace_accounts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "marketplace_account_closure_requests" ADD CONSTRAINT "marketplace_account_closure_requests_decided_by_admin_id_admins_id_fk" FOREIGN KEY ("decided_by_admin_id") REFERENCES "public"."admins"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "professional_profile_dispute_events" ADD CONSTRAINT "professional_profile_dispute_events_account_id_professional_accounts_account_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."professional_accounts"("account_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "professional_profile_dispute_events" ADD CONSTRAINT "professional_profile_dispute_events_profile_id_professionals_id_fk" FOREIGN KEY ("profile_id") REFERENCES "public"."professionals"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "professional_profile_dispute_events" ADD CONSTRAINT "professional_profile_dispute_events_actor_admin_id_admins_id_fk" FOREIGN KEY ("actor_admin_id") REFERENCES "public"."admins"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "marketplace_closure_request_pending_unique" ON "marketplace_account_closure_requests" USING btree ("account_id") WHERE "marketplace_account_closure_requests"."status" = 'pending';--> statement-breakpoint
CREATE INDEX "marketplace_closure_request_account_created_idx" ON "marketplace_account_closure_requests" USING btree ("account_id","requested_at");--> statement-breakpoint
CREATE INDEX "marketplace_closure_request_admin_idx" ON "marketplace_account_closure_requests" USING btree ("decided_by_admin_id");--> statement-breakpoint
CREATE INDEX "professional_dispute_event_account_created_idx" ON "professional_profile_dispute_events" USING btree ("account_id","created_at");--> statement-breakpoint
CREATE INDEX "professional_dispute_event_profile_idx" ON "professional_profile_dispute_events" USING btree ("profile_id");--> statement-breakpoint
CREATE INDEX "professional_dispute_event_admin_idx" ON "professional_profile_dispute_events" USING btree ("actor_admin_id");--> statement-breakpoint
ALTER TABLE "professional_accounts" ADD CONSTRAINT "professional_accounts_ownership_dispute_opened_by_admin_id_admins_id_fk" FOREIGN KEY ("ownership_dispute_opened_by_admin_id") REFERENCES "public"."admins"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "marketplace_account_events" ADD CONSTRAINT "marketplace_account_events_action_valid" CHECK ("marketplace_account_events"."action" IN ('account_suspended', 'account_restored', 'account_closed'));--> statement-breakpoint
ALTER TABLE "professional_accounts" ADD CONSTRAINT "professional_accounts_dispute_attribution_required" CHECK (("professional_accounts"."ownership_dispute_opened_at" IS NULL AND "professional_accounts"."ownership_dispute_opened_by_admin_id" IS NULL) OR ("professional_accounts"."ownership_dispute_opened_at" IS NOT NULL AND "professional_accounts"."ownership_dispute_opened_by_admin_id" IS NOT NULL AND "professional_accounts"."profile_id" IS NOT NULL));