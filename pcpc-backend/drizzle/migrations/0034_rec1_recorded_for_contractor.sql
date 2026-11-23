ALTER TABLE "instruction_responses" ADD COLUMN "recorded_by" uuid;--> statement-breakpoint
ALTER TABLE "instruction_responses" ADD COLUMN "recorded_method" text;--> statement-breakpoint
ALTER TABLE "instruction_responses" ADD COLUMN "happened_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "instruction_responses" ADD CONSTRAINT "instruction_responses_recorded_by_fk" FOREIGN KEY ("recorded_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "instruction_responses" ADD CONSTRAINT "instruction_responses_recorded_method_check" CHECK ("instruction_responses"."recorded_method" IS NULL OR "instruction_responses"."recorded_method" IN ('phone_call', 'whatsapp', 'in_person', 'email_reply', 'other'));