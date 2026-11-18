ALTER TABLE "attachments" ADD COLUMN "width" integer;--> statement-breakpoint
ALTER TABLE "attachments" ADD COLUMN "height" integer;--> statement-breakpoint
ALTER TABLE "attachments" ADD COLUMN "placeholder" text;--> statement-breakpoint
ALTER TABLE "attachments" ADD COLUMN "processed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "attachments" ADD CONSTRAINT "attachments_dimensions_check" CHECK (("attachments"."width" IS NULL OR "attachments"."width" > 0) AND ("attachments"."height" IS NULL OR "attachments"."height" > 0));