-- REFERENCE ONLY. This is what `pnpm db:generate` is expected to produce for Drop 3 (your file will have a different number and name).
-- If asked whether follows_instruction_id is a rename of another column, choose: create column.
-- instructions.priority and disciplines.may_be_pm are dropped (their values are discarded). No table is created, dropped or renamed.

CREATE SEQUENCE "public"."project_reference_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1;--> statement-breakpoint
ALTER TABLE "instructions" DROP CONSTRAINT "instructions_priority_check";--> statement-breakpoint
ALTER TABLE "instructions" ADD COLUMN "follows_instruction_id" uuid;--> statement-breakpoint
ALTER TABLE "instructions" ADD CONSTRAINT "instructions_follows_instruction_id_instructions_id_fk" FOREIGN KEY ("follows_instruction_id") REFERENCES "public"."instructions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "instructions_follows_idx" ON "instructions" USING btree ("follows_instruction_id");--> statement-breakpoint
ALTER TABLE "disciplines" DROP COLUMN "may_be_pm";--> statement-breakpoint
ALTER TABLE "instructions" DROP COLUMN "priority";