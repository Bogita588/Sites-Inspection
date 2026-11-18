CREATE TABLE "suggestions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"project_id" uuid NOT NULL,
	"reference" text NOT NULL,
	"site_visit_id" uuid,
	"description" text NOT NULL,
	"location_text" text,
	"status" text DEFAULT 'submitted' NOT NULL,
	"decision_reason" text,
	"decided_by" uuid,
	"decided_at" timestamp with time zone,
	"on_behalf_of_name" text,
	"visibility" text DEFAULT 'all_parties' NOT NULL,
	"recorded_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "suggestions_status_check" CHECK ("suggestions"."status" IN ('submitted', 'accepted', 'noted', 'declined')),
	CONSTRAINT "suggestions_visibility_check" CHECK ("suggestions"."visibility" IN ('internal', 'contractor', 'client', 'all_parties')),
	CONSTRAINT "suggestions_decision_check" CHECK (("suggestions"."status" = 'submitted') = ("suggestions"."decided_by" IS NULL))
);
--> statement-breakpoint
ALTER TABLE "attachments" DROP CONSTRAINT "attachments_entity_type_check";--> statement-breakpoint
ALTER TABLE "reference_counters" DROP CONSTRAINT "reference_counters_record_type_check";--> statement-breakpoint
ALTER TABLE "notification_preferences" DROP CONSTRAINT "notification_preferences_category_check";--> statement-breakpoint
ALTER TABLE "notifications" DROP CONSTRAINT "notifications_category_check";--> statement-breakpoint
ALTER TABLE "suggestions" ADD CONSTRAINT "suggestions_project_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "suggestions" ADD CONSTRAINT "suggestions_site_visit_fk" FOREIGN KEY ("site_visit_id") REFERENCES "public"."site_visits"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "suggestions" ADD CONSTRAINT "suggestions_decided_by_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "suggestions" ADD CONSTRAINT "suggestions_recorded_by_fk" FOREIGN KEY ("recorded_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "suggestions_project_reference_unique" ON "suggestions" USING btree ("project_id","reference");--> statement-breakpoint
CREATE INDEX "suggestions_project_idx" ON "suggestions" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "suggestions_site_visit_idx" ON "suggestions" USING btree ("site_visit_id");--> statement-breakpoint
ALTER TABLE "attachments" ADD CONSTRAINT "attachments_entity_type_check" CHECK ("attachments"."entity_type" IN ('observation', 'instruction', 'document_revision', 'site_visit', 'progress_report', 'extension_request', 'suggestion'));--> statement-breakpoint
ALTER TABLE "reference_counters" ADD CONSTRAINT "reference_counters_record_type_check" CHECK ("reference_counters"."record_type" IN ('site_visit', 'instruction', 'observation', 'document', 'progress_report', 'extension_request', 'suggestion'));--> statement-breakpoint
ALTER TABLE "notification_preferences" ADD CONSTRAINT "notification_preferences_category_check" CHECK ("notification_preferences"."category" IN ('instruction', 'suggestion'));--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_category_check" CHECK ("notifications"."category" IN ('instruction', 'suggestion'));