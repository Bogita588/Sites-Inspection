-- REFERENCE ONLY. This is what `pnpm db:generate` is expected to produce for Stage A (your file will have a different number and name).
-- It drops and recreates SIX check constraints, each one now allowing MORE values than before ('all_parties' as an audience, 'site_visit' as an attachment parent).
-- No table or column is created, dropped or renamed. Existing rows cannot violate a check that only allows more.
-- If your generated file contains anything else, stop and ask before applying it.

ALTER TABLE "attachments" DROP CONSTRAINT "attachments_entity_type_check";
ALTER TABLE "documents" DROP CONSTRAINT "documents_visibility_check";
ALTER TABLE "instructions" DROP CONSTRAINT "instructions_visibility_check";
ALTER TABLE "observations" DROP CONSTRAINT "observations_visibility_check";
ALTER TABLE "defects" DROP CONSTRAINT "defects_visibility_check";
ALTER TABLE "meetings" DROP CONSTRAINT "meetings_visibility_check";
ALTER TABLE "attachments" ADD CONSTRAINT "attachments_entity_type_check" CHECK ("attachments"."entity_type" IN ('observation', 'instruction', 'defect', 'document_revision', 'site_visit'));
ALTER TABLE "documents" ADD CONSTRAINT "documents_visibility_check" CHECK ("documents"."visibility" IN ('internal', 'contractor', 'client', 'all_parties'));
ALTER TABLE "instructions" ADD CONSTRAINT "instructions_visibility_check" CHECK ("instructions"."visibility" IN ('internal', 'contractor', 'client', 'all_parties'));
ALTER TABLE "observations" ADD CONSTRAINT "observations_visibility_check" CHECK ("observations"."visibility" IN ('internal', 'contractor', 'client', 'all_parties'));
ALTER TABLE "defects" ADD CONSTRAINT "defects_visibility_check" CHECK ("defects"."visibility" IN ('internal', 'contractor', 'client', 'all_parties'));
ALTER TABLE "meetings" ADD CONSTRAINT "meetings_visibility_check" CHECK ("meetings"."visibility" IN ('internal', 'contractor', 'client', 'all_parties'));