ALTER TABLE "site_visits" ADD COLUMN "acknowledged_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "site_visits" ADD COLUMN "acknowledged_by_user_id" uuid;--> statement-breakpoint
ALTER TABLE "site_visits" ADD COLUMN "acknowledgement_recorded_by" uuid;--> statement-breakpoint
ALTER TABLE "site_visits" ADD COLUMN "acknowledgement_method" text;