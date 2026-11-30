CREATE TYPE "public"."marketplace_engagement_status" AS ENUM('accepted', 'in_progress', 'completion_proposed', 'completed', 'disputed', 'administratively_closed');--> statement-breakpoint
CREATE TYPE "public"."marketplace_enquiry_status" AS ENUM('new', 'pending_professional_response', 'accepted', 'declined', 'cancelled');--> statement-breakpoint
CREATE TABLE "marketplace_engagement_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"engagement_id" uuid NOT NULL,
	"action" text NOT NULL,
	"actor_kind" text NOT NULL,
	"actor_account_id" uuid,
	"actor_admin_id" uuid,
	"previous_status" "marketplace_engagement_status",
	"next_status" "marketplace_engagement_status" NOT NULL,
	"detail" text,
	"reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "marketplace_engagement_events_action_valid" CHECK ("marketplace_engagement_events"."action" IN ('created', 'progress_updated', 'completion_proposed', 'completed', 'disputed', 'administratively_closed')),
	CONSTRAINT "marketplace_engagement_events_actor_valid" CHECK (("marketplace_engagement_events"."actor_kind" IN ('client', 'professional') AND "marketplace_engagement_events"."actor_account_id" IS NOT NULL AND "marketplace_engagement_events"."actor_admin_id" IS NULL) OR ("marketplace_engagement_events"."actor_kind" = 'administrator' AND "marketplace_engagement_events"."actor_account_id" IS NULL AND "marketplace_engagement_events"."actor_admin_id" IS NOT NULL) OR ("marketplace_engagement_events"."actor_kind" = 'system' AND "marketplace_engagement_events"."actor_account_id" IS NULL AND "marketplace_engagement_events"."actor_admin_id" IS NULL)),
	CONSTRAINT "marketplace_engagement_events_admin_reason_required" CHECK ("marketplace_engagement_events"."actor_kind" <> 'administrator' OR ("marketplace_engagement_events"."reason" IS NOT NULL AND length(btrim("marketplace_engagement_events"."reason")) > 0))
);
--> statement-breakpoint
CREATE TABLE "marketplace_engagements" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"enquiry_id" uuid NOT NULL,
	"client_account_id" uuid NOT NULL,
	"professional_account_id" uuid NOT NULL,
	"status" "marketplace_engagement_status" DEFAULT 'accepted' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "marketplace_engagements_enquiry_id_unique" UNIQUE("enquiry_id"),
	CONSTRAINT "marketplace_engagements_distinct_participants" CHECK ("marketplace_engagements"."client_account_id" <> "marketplace_engagements"."professional_account_id")
);
--> statement-breakpoint
CREATE TABLE "marketplace_enquiries" (
	"enquiry_id" uuid PRIMARY KEY NOT NULL,
	"client_account_id" uuid NOT NULL,
	"assigned_professional_account_id" uuid,
	"status" "marketplace_enquiry_status" DEFAULT 'new' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "marketplace_enquiries_response_requires_assignee" CHECK ("marketplace_enquiries"."status" NOT IN ('pending_professional_response', 'accepted', 'declined') OR "marketplace_enquiries"."assigned_professional_account_id" IS NOT NULL)
);
--> statement-breakpoint
CREATE TABLE "marketplace_enquiry_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"enquiry_id" uuid NOT NULL,
	"action" text NOT NULL,
	"actor_kind" text NOT NULL,
	"actor_account_id" uuid,
	"actor_admin_id" uuid,
	"previous_status" "marketplace_enquiry_status",
	"next_status" "marketplace_enquiry_status" NOT NULL,
	"previous_professional_account_id" uuid,
	"assigned_professional_account_id" uuid,
	"reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "marketplace_enquiry_events_action_valid" CHECK ("marketplace_enquiry_events"."action" IN ('submitted', 'assigned', 'accepted', 'declined', 'cancelled', 'reassigned')),
	CONSTRAINT "marketplace_enquiry_events_actor_valid" CHECK (("marketplace_enquiry_events"."actor_kind" IN ('client', 'professional') AND "marketplace_enquiry_events"."actor_account_id" IS NOT NULL AND "marketplace_enquiry_events"."actor_admin_id" IS NULL) OR ("marketplace_enquiry_events"."actor_kind" = 'administrator' AND "marketplace_enquiry_events"."actor_account_id" IS NULL AND "marketplace_enquiry_events"."actor_admin_id" IS NOT NULL) OR ("marketplace_enquiry_events"."actor_kind" = 'system' AND "marketplace_enquiry_events"."actor_account_id" IS NULL AND "marketplace_enquiry_events"."actor_admin_id" IS NULL)),
	CONSTRAINT "marketplace_enquiry_events_admin_reason_required" CHECK ("marketplace_enquiry_events"."actor_kind" <> 'administrator' OR ("marketplace_enquiry_events"."reason" IS NOT NULL AND length(btrim("marketplace_enquiry_events"."reason")) > 0))
);
--> statement-breakpoint
ALTER TABLE "marketplace_engagement_events" ADD CONSTRAINT "marketplace_engagement_events_engagement_id_marketplace_engagements_id_fk" FOREIGN KEY ("engagement_id") REFERENCES "public"."marketplace_engagements"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "marketplace_engagement_events" ADD CONSTRAINT "marketplace_engagement_events_actor_account_id_marketplace_accounts_id_fk" FOREIGN KEY ("actor_account_id") REFERENCES "public"."marketplace_accounts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "marketplace_engagement_events" ADD CONSTRAINT "marketplace_engagement_events_actor_admin_id_admins_id_fk" FOREIGN KEY ("actor_admin_id") REFERENCES "public"."admins"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "marketplace_engagements" ADD CONSTRAINT "marketplace_engagements_enquiry_id_marketplace_enquiries_enquiry_id_fk" FOREIGN KEY ("enquiry_id") REFERENCES "public"."marketplace_enquiries"("enquiry_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "marketplace_engagements" ADD CONSTRAINT "marketplace_engagements_client_account_id_marketplace_accounts_id_fk" FOREIGN KEY ("client_account_id") REFERENCES "public"."marketplace_accounts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "marketplace_engagements" ADD CONSTRAINT "marketplace_engagements_professional_account_id_professional_accounts_account_id_fk" FOREIGN KEY ("professional_account_id") REFERENCES "public"."professional_accounts"("account_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "marketplace_enquiries" ADD CONSTRAINT "marketplace_enquiries_enquiry_id_enquiries_id_fk" FOREIGN KEY ("enquiry_id") REFERENCES "public"."enquiries"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "marketplace_enquiries" ADD CONSTRAINT "marketplace_enquiries_client_account_id_marketplace_accounts_id_fk" FOREIGN KEY ("client_account_id") REFERENCES "public"."marketplace_accounts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "marketplace_enquiries" ADD CONSTRAINT "marketplace_enquiries_assigned_professional_account_id_professional_accounts_account_id_fk" FOREIGN KEY ("assigned_professional_account_id") REFERENCES "public"."professional_accounts"("account_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "marketplace_enquiry_events" ADD CONSTRAINT "marketplace_enquiry_events_enquiry_id_marketplace_enquiries_enquiry_id_fk" FOREIGN KEY ("enquiry_id") REFERENCES "public"."marketplace_enquiries"("enquiry_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "marketplace_enquiry_events" ADD CONSTRAINT "marketplace_enquiry_events_actor_account_id_marketplace_accounts_id_fk" FOREIGN KEY ("actor_account_id") REFERENCES "public"."marketplace_accounts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "marketplace_enquiry_events" ADD CONSTRAINT "marketplace_enquiry_events_actor_admin_id_admins_id_fk" FOREIGN KEY ("actor_admin_id") REFERENCES "public"."admins"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "marketplace_enquiry_events" ADD CONSTRAINT "marketplace_enquiry_events_previous_professional_account_id_professional_accounts_account_id_fk" FOREIGN KEY ("previous_professional_account_id") REFERENCES "public"."professional_accounts"("account_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "marketplace_enquiry_events" ADD CONSTRAINT "marketplace_enquiry_events_assigned_professional_account_id_professional_accounts_account_id_fk" FOREIGN KEY ("assigned_professional_account_id") REFERENCES "public"."professional_accounts"("account_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "marketplace_engagement_events_engagement_created_idx" ON "marketplace_engagement_events" USING btree ("engagement_id","created_at");--> statement-breakpoint
CREATE INDEX "marketplace_engagement_events_admin_created_idx" ON "marketplace_engagement_events" USING btree ("actor_admin_id","created_at");--> statement-breakpoint
CREATE INDEX "marketplace_engagements_client_created_idx" ON "marketplace_engagements" USING btree ("client_account_id","created_at");--> statement-breakpoint
CREATE INDEX "marketplace_engagements_professional_status_idx" ON "marketplace_engagements" USING btree ("professional_account_id","status");--> statement-breakpoint
CREATE INDEX "marketplace_engagements_status_created_idx" ON "marketplace_engagements" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "marketplace_enquiries_client_created_idx" ON "marketplace_enquiries" USING btree ("client_account_id","created_at");--> statement-breakpoint
CREATE INDEX "marketplace_enquiries_assignee_status_created_idx" ON "marketplace_enquiries" USING btree ("assigned_professional_account_id","status","created_at");--> statement-breakpoint
CREATE INDEX "marketplace_enquiries_status_created_idx" ON "marketplace_enquiries" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "marketplace_enquiry_events_enquiry_created_idx" ON "marketplace_enquiry_events" USING btree ("enquiry_id","created_at");--> statement-breakpoint
CREATE INDEX "marketplace_enquiry_events_admin_created_idx" ON "marketplace_enquiry_events" USING btree ("actor_admin_id","created_at");