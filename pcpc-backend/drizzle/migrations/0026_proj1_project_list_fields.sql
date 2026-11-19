ALTER TABLE "projects" DROP CONSTRAINT "projects_lifecycle_phase_check";--> statement-breakpoint
UPDATE "projects" SET "lifecycle_phase" = CASE "lifecycle_phase" WHEN 'scoping' THEN 'design_stage' WHEN 'design' THEN 'design_stage' WHEN 'implementation' THEN 'in_progress' WHEN 'completion' THEN 'completed' ELSE "lifecycle_phase" END;--> statement-breakpoint
ALTER TABLE "projects" ALTER COLUMN "lifecycle_phase" SET DEFAULT 'design_stage';--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "county" text;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "client_phase" text;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "budget" numeric(16, 2);--> statement-breakpoint
UPDATE "projects" SET "reference" = upper(btrim("reference"));--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_reference_format_check" CHECK ("projects"."reference" = upper(btrim("projects"."reference")) AND length("projects"."reference") BETWEEN 2 AND 40);--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_budget_check" CHECK ("projects"."budget" IS NULL OR "projects"."budget" >= 0);--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_lifecycle_phase_check" CHECK ("projects"."lifecycle_phase" IN ('design_stage', 'dr_submitted', 'tendering', 'pending_ter', 're_tendering', 'pending_ter_approval', 'in_progress', 'completed', 'on_hold'));