CREATE TABLE "instruction_emails" (
	"id" uuid PRIMARY KEY NOT NULL,
	"project_id" uuid NOT NULL,
	"instruction_id" uuid NOT NULL,
	"recipient_user_id" uuid NOT NULL,
	"link_id" uuid NOT NULL,
	"method" text,
	"prepared_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"opened_at" timestamp with time zone,
	"confirmed_at" timestamp with time zone,
	"confirmed_by" uuid,
	"reminder_sent_at" timestamp with time zone,
	"superseded_at" timestamp with time zone,
	CONSTRAINT "instruction_emails_method_check" CHECK ("instruction_emails"."method" IS NULL OR "instruction_emails"."method" IN ('mail_app', 'platform'))
);
--> statement-breakpoint
ALTER TABLE "instruction_emails" ADD CONSTRAINT "instruction_emails_project_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "instruction_emails" ADD CONSTRAINT "instruction_emails_instruction_fk" FOREIGN KEY ("instruction_id") REFERENCES "public"."instructions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "instruction_emails" ADD CONSTRAINT "instruction_emails_recipient_fk" FOREIGN KEY ("recipient_user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "instruction_emails" ADD CONSTRAINT "instruction_emails_link_fk" FOREIGN KEY ("link_id") REFERENCES "public"."access_links"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "instruction_emails" ADD CONSTRAINT "instruction_emails_prepared_by_fk" FOREIGN KEY ("prepared_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "instruction_emails" ADD CONSTRAINT "instruction_emails_confirmed_by_fk" FOREIGN KEY ("confirmed_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "instruction_emails_instruction_idx" ON "instruction_emails" USING btree ("instruction_id","recipient_user_id");--> statement-breakpoint
CREATE INDEX "instruction_emails_unconfirmed_idx" ON "instruction_emails" USING btree ("created_at") WHERE "instruction_emails"."confirmed_at" IS NULL AND "instruction_emails"."superseded_at" IS NULL AND "instruction_emails"."reminder_sent_at" IS NULL;