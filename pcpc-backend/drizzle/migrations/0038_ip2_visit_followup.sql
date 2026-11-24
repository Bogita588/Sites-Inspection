CREATE TABLE "visit_followup_lines" (
	"id" uuid PRIMARY KEY NOT NULL,
	"project_id" uuid NOT NULL,
	"site_visit_id" uuid NOT NULL,
	"instruction_id" uuid NOT NULL,
	"status" text NOT NULL,
	"note" text NOT NULL,
	"filled_by" uuid NOT NULL,
	"reported_by_contractor" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "visit_followup_lines_status_check" CHECK ("visit_followup_lines"."status" IN ('done', 'partly', 'not_started', 'blocked'))
);
--> statement-breakpoint
ALTER TABLE "visit_followup_lines" ADD CONSTRAINT "visit_followup_lines_visit_fk" FOREIGN KEY ("site_visit_id") REFERENCES "public"."site_visits"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "visit_followup_lines" ADD CONSTRAINT "visit_followup_lines_instruction_fk" FOREIGN KEY ("instruction_id") REFERENCES "public"."instructions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "visit_followup_lines" ADD CONSTRAINT "visit_followup_lines_user_fk" FOREIGN KEY ("filled_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "visit_followup_lines_visit_instruction_unique" ON "visit_followup_lines" USING btree ("site_visit_id","instruction_id");--> statement-breakpoint
CREATE INDEX "visit_followup_lines_instruction_idx" ON "visit_followup_lines" USING btree ("instruction_id");