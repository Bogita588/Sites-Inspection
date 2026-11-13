ALTER TABLE "instructions" DROP CONSTRAINT "instructions_category_check";--> statement-breakpoint
ALTER TABLE "instructions" DROP CONSTRAINT "instructions_status_check";--> statement-breakpoint
DROP INDEX "disciplines_key_unique";--> statement-breakpoint
ALTER TABLE "disciplines" ADD COLUMN "short_code" text;--> statement-breakpoint
ALTER TABLE "disciplines" ADD COLUMN "may_be_pm" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "instructions" ADD COLUMN "instruction_type" text;--> statement-breakpoint
ALTER TABLE "instructions" DROP COLUMN "category";--> statement-breakpoint
ALTER TABLE "disciplines" ADD CONSTRAINT "disciplines_key_unique" UNIQUE("key");--> statement-breakpoint
ALTER TABLE "instructions" ADD CONSTRAINT "instructions_type_check" CHECK ("instructions"."instruction_type" IS NULL OR "instructions"."instruction_type" IN ('defect_rectification', 'design_clarification', 'design_change', 'hse_compliance', 'quality_testing', 'work_sequence', 'suspension_hold', 'site_logistics', 'statutory_compliance'));--> statement-breakpoint
ALTER TABLE "instructions" ADD CONSTRAINT "instructions_status_check" CHECK ("instructions"."status" IN ('draft', 'issued', 'acknowledged', 'in_progress', 'submitted_for_verification', 'site_verified', 'completed', 'paused', 'withdrawn', 'reopened', 'on_hold'));