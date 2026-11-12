ALTER TABLE "attachments" DROP CONSTRAINT "attachments_entity_type_check";--> statement-breakpoint
ALTER TABLE "documents" DROP CONSTRAINT "documents_visibility_check";--> statement-breakpoint
ALTER TABLE "instructions" DROP CONSTRAINT "instructions_visibility_check";--> statement-breakpoint
ALTER TABLE "observations" DROP CONSTRAINT "observations_visibility_check";--> statement-breakpoint
ALTER TABLE "defects" DROP CONSTRAINT "defects_visibility_check";--> statement-breakpoint
ALTER TABLE "meetings" DROP CONSTRAINT "meetings_visibility_check";--> statement-breakpoint
ALTER TABLE "attachments" ADD CONSTRAINT "attachments_entity_type_check" CHECK ("attachments"."entity_type" IN ('observation', 'instruction', 'defect', 'document_revision', 'site_visit'));--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_visibility_check" CHECK ("documents"."visibility" IN ('internal', 'contractor', 'client', 'all_parties'));--> statement-breakpoint
ALTER TABLE "instructions" ADD CONSTRAINT "instructions_visibility_check" CHECK ("instructions"."visibility" IN ('internal', 'contractor', 'client', 'all_parties'));--> statement-breakpoint
ALTER TABLE "observations" ADD CONSTRAINT "observations_visibility_check" CHECK ("observations"."visibility" IN ('internal', 'contractor', 'client', 'all_parties'));--> statement-breakpoint
ALTER TABLE "defects" ADD CONSTRAINT "defects_visibility_check" CHECK ("defects"."visibility" IN ('internal', 'contractor', 'client', 'all_parties'));--> statement-breakpoint
ALTER TABLE "meetings" ADD CONSTRAINT "meetings_visibility_check" CHECK ("meetings"."visibility" IN ('internal', 'contractor', 'client', 'all_parties'));