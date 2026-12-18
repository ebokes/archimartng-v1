CREATE TABLE "marketplace_engagement_cancellation_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"engagement_id" uuid NOT NULL,
	"requester_account_id" uuid NOT NULL,
	"requester_kind" text NOT NULL,
	"reason" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"requested_at" timestamp with time zone DEFAULT now() NOT NULL,
	"decided_by_admin_id" uuid,
	"decision_reason" text,
	"decided_at" timestamp with time zone,
	CONSTRAINT "engagement_cancellation_requests_kind_valid" CHECK ("marketplace_engagement_cancellation_requests"."requester_kind" IN ('client', 'professional')),
	CONSTRAINT "engagement_cancellation_requests_status_valid" CHECK ("marketplace_engagement_cancellation_requests"."status" IN ('pending', 'approved', 'declined')),
	CONSTRAINT "engagement_cancellation_requests_reason_nonblank" CHECK (length(btrim("marketplace_engagement_cancellation_requests"."reason")) > 0),
	CONSTRAINT "engagement_cancellation_requests_decision_valid" CHECK (("marketplace_engagement_cancellation_requests"."status" = 'pending' AND "marketplace_engagement_cancellation_requests"."decided_by_admin_id" IS NULL AND "marketplace_engagement_cancellation_requests"."decision_reason" IS NULL AND "marketplace_engagement_cancellation_requests"."decided_at" IS NULL) OR ("marketplace_engagement_cancellation_requests"."status" <> 'pending' AND "marketplace_engagement_cancellation_requests"."decided_by_admin_id" IS NOT NULL AND "marketplace_engagement_cancellation_requests"."decision_reason" IS NOT NULL AND length(btrim("marketplace_engagement_cancellation_requests"."decision_reason")) > 0 AND "marketplace_engagement_cancellation_requests"."decided_at" IS NOT NULL))
);
--> statement-breakpoint
ALTER TABLE "marketplace_engagement_events" DROP CONSTRAINT "marketplace_engagement_events_action_valid";--> statement-breakpoint
ALTER TABLE "marketplace_engagement_cancellation_requests" ADD CONSTRAINT "marketplace_engagement_cancellation_requests_engagement_id_marketplace_engagements_id_fk" FOREIGN KEY ("engagement_id") REFERENCES "public"."marketplace_engagements"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "marketplace_engagement_cancellation_requests" ADD CONSTRAINT "marketplace_engagement_cancellation_requests_requester_account_id_marketplace_accounts_id_fk" FOREIGN KEY ("requester_account_id") REFERENCES "public"."marketplace_accounts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "marketplace_engagement_cancellation_requests" ADD CONSTRAINT "marketplace_engagement_cancellation_requests_decided_by_admin_id_admins_id_fk" FOREIGN KEY ("decided_by_admin_id") REFERENCES "public"."admins"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "engagement_cancellation_requests_engagement_created_idx" ON "marketplace_engagement_cancellation_requests" USING btree ("engagement_id","requested_at");--> statement-breakpoint
CREATE INDEX "engagement_cancellation_requests_status_created_idx" ON "marketplace_engagement_cancellation_requests" USING btree ("status","requested_at");--> statement-breakpoint
CREATE UNIQUE INDEX "engagement_cancellation_requests_one_pending_idx" ON "marketplace_engagement_cancellation_requests" USING btree ("engagement_id") WHERE "marketplace_engagement_cancellation_requests"."status" = 'pending';--> statement-breakpoint
ALTER TABLE "marketplace_engagement_events" ADD CONSTRAINT "marketplace_engagement_events_request_reason_required" CHECK ("marketplace_engagement_events"."action" NOT IN ('disputed', 'cancellation_requested') OR ("marketplace_engagement_events"."reason" IS NOT NULL AND length(btrim("marketplace_engagement_events"."reason")) > 0));--> statement-breakpoint
ALTER TABLE "marketplace_engagement_events" ADD CONSTRAINT "marketplace_engagement_events_action_valid" CHECK ("marketplace_engagement_events"."action" IN ('created', 'progress_updated', 'completion_proposed', 'completed', 'disputed', 'dispute_resolved', 'cancellation_requested', 'cancellation_approved', 'cancellation_declined', 'administratively_closed'));