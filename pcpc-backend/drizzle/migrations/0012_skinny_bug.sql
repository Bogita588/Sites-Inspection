ALTER TABLE "attachments" ADD COLUMN "signatory_name" text;--> statement-breakpoint
ALTER TABLE "attachments" ADD COLUMN "signatory_organisation" text;--> statement-breakpoint
ALTER TABLE "attachments" ADD COLUMN "signatory_role" text;--> statement-breakpoint
ALTER TABLE "attachments" ADD COLUMN "signed_on" date;