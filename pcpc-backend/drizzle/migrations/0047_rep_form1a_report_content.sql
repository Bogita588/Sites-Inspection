ALTER TABLE "progress_reports" ADD COLUMN "template_version" integer;--> statement-breakpoint
ALTER TABLE "progress_reports" ADD COLUMN "content" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "progress_reports" ADD COLUMN "week_number" integer;--> statement-breakpoint
ALTER TABLE "progress_reports" ADD COLUMN "document_number" text;