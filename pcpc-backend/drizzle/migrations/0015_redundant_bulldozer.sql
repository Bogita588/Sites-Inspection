-- Safety: defects and meetings were removed from the product. Refuse to drop them if they hold any data (the whole migration then rolls back).
DO $$
BEGIN
	IF EXISTS (SELECT 1 FROM "defects") OR EXISTS (SELECT 1 FROM "defect_instruction_links") OR EXISTS (SELECT 1 FROM "meetings")
		OR EXISTS (SELECT 1 FROM "meeting_attendees") OR EXISTS (SELECT 1 FROM "meeting_items")
		OR EXISTS (SELECT 1 FROM "attachments" WHERE "entity_type" = 'defect') THEN
		RAISE EXCEPTION 'Refusing to drop defects and meetings: they contain data';
	END IF;
END $$;--> statement-breakpoint
-- Their reference counters (DEF, MTG) are meaningless now, and would break the narrower check below.
DELETE FROM "reference_counters" WHERE "record_type" IN ('defect', 'meeting');--> statement-breakpoint
ALTER TABLE "defect_instruction_links" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "defects" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "meeting_attendees" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "meeting_items" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "meetings" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
DROP TABLE "defect_instruction_links" CASCADE;--> statement-breakpoint
DROP TABLE "defects" CASCADE;--> statement-breakpoint
DROP TABLE "meeting_attendees" CASCADE;--> statement-breakpoint
DROP TABLE "meeting_items" CASCADE;--> statement-breakpoint
DROP TABLE "meetings" CASCADE;--> statement-breakpoint
ALTER TABLE "attachments" DROP CONSTRAINT "attachments_entity_type_check";--> statement-breakpoint
ALTER TABLE "reference_counters" DROP CONSTRAINT "reference_counters_record_type_check";--> statement-breakpoint
ALTER TABLE "attachments" ADD CONSTRAINT "attachments_entity_type_check" CHECK ("attachments"."entity_type" IN ('observation', 'instruction', 'document_revision', 'site_visit', 'progress_report', 'extension_request'));--> statement-breakpoint
ALTER TABLE "reference_counters" ADD CONSTRAINT "reference_counters_record_type_check" CHECK ("reference_counters"."record_type" IN ('site_visit', 'instruction', 'observation', 'document', 'progress_report', 'extension_request'));