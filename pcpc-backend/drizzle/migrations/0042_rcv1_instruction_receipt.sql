ALTER TABLE "instructions" ADD COLUMN "contractor_first_seen_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "instructions" ADD COLUMN "contractor_first_seen_by" uuid;