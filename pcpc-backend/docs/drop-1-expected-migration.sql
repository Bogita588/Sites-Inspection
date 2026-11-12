-- REFERENCE ONLY. This is what `pnpm db:generate` is expected to produce for Drop 1 (your file will have a different number and name).
-- When it asks whether source_key is a rename of another column, choose: + source_key create column.
-- It drops three checks, adds one column, drops two columns (observations.category and observations.affects_boq, which you decided to drop)
-- and re-adds the status check allowing MORE values than before. No table is created, dropped or renamed.

ALTER TABLE "observations" DROP CONSTRAINT "observations_category_check";
ALTER TABLE "site_visits" DROP CONSTRAINT "site_visits_emergency_reason_check";
ALTER TABLE "site_visits" DROP CONSTRAINT "site_visits_status_check";
ALTER TABLE "site_visits" ALTER COLUMN "status" SET DEFAULT 'open';
ALTER TABLE "observations" ADD COLUMN "source_key" text;
ALTER TABLE "observations" DROP COLUMN "category";
ALTER TABLE "observations" DROP COLUMN "affects_boq";
ALTER TABLE "site_visits" ADD CONSTRAINT "site_visits_status_check" CHECK ("site_visits"."status" IN ('open', 'closed', 'requested', 'approved', 'rejected', 'completed', 'cancelled'));