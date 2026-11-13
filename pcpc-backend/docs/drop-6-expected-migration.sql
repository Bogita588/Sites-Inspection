-- REFERENCE ONLY. This is what `pnpm db:generate` is expected to produce for Drop 6 (your file will have a different number and name).
-- Removes the BOQ flag, replaces the document category rule, and adds the optional checklist of a Site Instruction Manual sheet.

ALTER TABLE "documents" DROP CONSTRAINT "documents_category_check";--> statement-breakpoint
ALTER TABLE "site_visits" ADD COLUMN "report_kinds" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "instructions" DROP COLUMN "affects_boq";--> statement-breakpoint
ALTER TABLE "defects" DROP COLUMN "affects_boq";--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_category_check" CHECK ("documents"."category" IN ('architectural_drawing', 'structural_drawing', 'services_drawing', 'specification', 'contract', 'tender_document', 'test_certificate', 'laboratory_report', 'contractor_submission', 'cow_report', 'meeting_minutes', 'completion_document', 'other'));--> statement-breakpoint
ALTER TABLE "site_visits" ADD CONSTRAINT "site_visits_report_kinds_check" CHECK ("site_visits"."report_kinds" <@ ARRAY['site_report', 'site_instruction', 'site_incident']::text[]);