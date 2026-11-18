ALTER TABLE "instructions" ADD COLUMN "suggestion_id" uuid;--> statement-breakpoint
ALTER TABLE "instructions" ADD CONSTRAINT "instructions_suggestion_fk" FOREIGN KEY ("suggestion_id") REFERENCES "public"."suggestions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "instructions_suggestion_idx" ON "instructions" USING btree ("suggestion_id");