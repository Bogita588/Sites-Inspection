CREATE TABLE "project_phase_history" (
	"id" uuid PRIMARY KEY NOT NULL,
	"project_id" uuid NOT NULL,
	"from_phase" text,
	"to_phase" text NOT NULL,
	"effective_date" date NOT NULL,
	"note" text,
	"changed_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "project_phase_history_to_phase_check" CHECK ("project_phase_history"."to_phase" IN ('design_stage', 'dr_submitted', 'tendering', 'pending_ter', 're_tendering', 'pending_ter_approval', 'in_progress', 'completed', 'closed', 'on_hold')),
	CONSTRAINT "project_phase_history_from_phase_check" CHECK ("project_phase_history"."from_phase" IS NULL OR "project_phase_history"."from_phase" IN ('design_stage', 'dr_submitted', 'tendering', 'pending_ter', 're_tendering', 'pending_ter_approval', 'in_progress', 'completed', 'closed', 'on_hold'))
);
--> statement-breakpoint
ALTER TABLE "notification_preferences" DROP CONSTRAINT "notification_preferences_category_check";--> statement-breakpoint
ALTER TABLE "notifications" DROP CONSTRAINT "notifications_category_check";--> statement-breakpoint
ALTER TABLE "project_phase_history" ADD CONSTRAINT "project_phase_history_project_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_phase_history" ADD CONSTRAINT "project_phase_history_changed_by_fk" FOREIGN KEY ("changed_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "project_phase_history_project_idx" ON "project_phase_history" USING btree ("project_id","created_at");--> statement-breakpoint
ALTER TABLE "notification_preferences" ADD CONSTRAINT "notification_preferences_category_check" CHECK ("notification_preferences"."category" IN ('instruction', 'suggestion', 'project'));--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_category_check" CHECK ("notifications"."category" IN ('instruction', 'suggestion', 'project'));--> statement-breakpoint
-- Projects that already exist start their history in the phase they are in now.
INSERT INTO "project_phase_history" ("id", "project_id", "from_phase", "to_phase", "effective_date", "created_at")
SELECT gen_random_uuid(), "id", NULL, "lifecycle_phase", ("created_at" AT TIME ZONE 'Africa/Nairobi')::date, now() FROM "projects";
