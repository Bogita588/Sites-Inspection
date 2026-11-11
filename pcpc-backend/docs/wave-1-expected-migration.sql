-- REFERENCE ONLY. This is what `pnpm db:generate` is expected to produce for wave 1 (your file will have a different number and name).
-- It is purely additive: one new table, ten columns, one foreign key and six checks. Nothing is dropped or renamed.
-- If your generated file contains a DROP, a RENAME, or anything else not listed here, stop and ask before applying it.

CREATE TABLE "system_settings" (
	"key" text PRIMARY KEY NOT NULL,
	"value" jsonb NOT NULL,
	"updated_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "attachments" ADD COLUMN "kind" text DEFAULT 'evidence' NOT NULL;--> statement-breakpoint
ALTER TABLE "attachments" ADD COLUMN "sim_page_number" integer;--> statement-breakpoint
ALTER TABLE "instructions" ADD COLUMN "category" text DEFAULT 'general' NOT NULL;--> statement-breakpoint
ALTER TABLE "instructions" ADD COLUMN "affects_boq" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "instructions" ADD COLUMN "amendment_count" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "observations" ADD COLUMN "category" text DEFAULT 'general' NOT NULL;--> statement-breakpoint
ALTER TABLE "observations" ADD COLUMN "affects_boq" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "site_visits" ADD COLUMN "emergency_reason" text;--> statement-breakpoint
ALTER TABLE "defects" ADD COLUMN "category" text DEFAULT 'general' NOT NULL;--> statement-breakpoint
ALTER TABLE "defects" ADD COLUMN "affects_boq" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "system_settings" ADD CONSTRAINT "system_settings_updated_by_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attachments" ADD CONSTRAINT "attachments_kind_check" CHECK ("attachments"."kind" IN ('evidence', 'sim_page'));--> statement-breakpoint
ALTER TABLE "attachments" ADD CONSTRAINT "attachments_sim_page_number_check" CHECK ("attachments"."sim_page_number" IS NULL OR ("attachments"."kind" = 'sim_page' AND "attachments"."sim_page_number" > 0));--> statement-breakpoint
ALTER TABLE "instructions" ADD CONSTRAINT "instructions_category_check" CHECK ("instructions"."category" IN ('general', 'quality', 'health_safety', 'design', 'progress', 'other'));--> statement-breakpoint
ALTER TABLE "observations" ADD CONSTRAINT "observations_category_check" CHECK ("observations"."category" IN ('general', 'quality', 'health_safety', 'design', 'progress', 'other'));--> statement-breakpoint
ALTER TABLE "site_visits" ADD CONSTRAINT "site_visits_emergency_reason_check" CHECK ("site_visits"."visit_type" <> 'emergency' OR length(trim(coalesce("site_visits"."emergency_reason", ''))) >= 10);--> statement-breakpoint
ALTER TABLE "defects" ADD CONSTRAINT "defects_category_check" CHECK ("defects"."category" IN ('general', 'quality', 'health_safety', 'design', 'progress', 'other'));