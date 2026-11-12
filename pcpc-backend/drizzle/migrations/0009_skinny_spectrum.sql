ALTER TABLE "observations" DROP CONSTRAINT "observations_category_check";--> statement-breakpoint
ALTER TABLE "site_visits" DROP CONSTRAINT "site_visits_emergency_reason_check";--> statement-breakpoint
ALTER TABLE "site_visits" DROP CONSTRAINT "site_visits_status_check";--> statement-breakpoint
ALTER TABLE "site_visits" ALTER COLUMN "status" SET DEFAULT 'open';--> statement-breakpoint
ALTER TABLE "observations" ADD COLUMN "source_key" text;--> statement-breakpoint
ALTER TABLE "observations" DROP COLUMN "category";--> statement-breakpoint
ALTER TABLE "observations" DROP COLUMN "affects_boq";--> statement-breakpoint
ALTER TABLE "site_visits" ADD CONSTRAINT "site_visits_status_check" CHECK ("site_visits"."status" IN ('open', 'closed', 'requested', 'approved', 'rejected', 'completed', 'cancelled'));