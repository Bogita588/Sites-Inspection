-- REFERENCE ONLY. This is what `pnpm db:generate` is expected to produce for Drop 5 (your file will have a different number and name).
-- Four new, optional columns on attachments, for who signed a page of the paper manual. Nothing else changes.

ALTER TABLE "attachments" ADD COLUMN "signatory_name" text;--> statement-breakpoint
ALTER TABLE "attachments" ADD COLUMN "signatory_organisation" text;--> statement-breakpoint
ALTER TABLE "attachments" ADD COLUMN "signatory_role" text;--> statement-breakpoint
ALTER TABLE "attachments" ADD COLUMN "signed_on" date;