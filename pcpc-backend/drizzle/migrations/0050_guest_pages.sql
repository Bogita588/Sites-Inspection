CREATE TABLE "guest_page_codes" (
	"id" uuid PRIMARY KEY NOT NULL,
	"page_id" uuid NOT NULL,
	"code_hash" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"used_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "guest_page_codes_attempts_check" CHECK ("guest_page_codes"."attempts" >= 0)
);
--> statement-breakpoint
CREATE TABLE "guest_pages" (
	"id" uuid PRIMARY KEY NOT NULL,
	"token_hash" text NOT NULL,
	"project_id" uuid NOT NULL,
	"site_visit_id" uuid NOT NULL,
	"recipient_user_id" uuid NOT NULL,
	"audience" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"revoked_at" timestamp with time zone,
	"revoked_by" uuid,
	"last_opened_at" timestamp with time zone,
	"open_count" integer DEFAULT 0 NOT NULL,
	"renewal_requested_at" timestamp with time zone,
	CONSTRAINT "guest_pages_audience_check" CHECK ("guest_pages"."audience" IN ('contractor', 'client', 'beneficiary')),
	CONSTRAINT "guest_pages_open_count_check" CHECK ("guest_pages"."open_count" >= 0)
);
--> statement-breakpoint
ALTER TABLE "suggestions" ADD COLUMN "submitted_via_page_id" uuid;--> statement-breakpoint
ALTER TABLE "guest_page_codes" ADD CONSTRAINT "guest_page_codes_page_fk" FOREIGN KEY ("page_id") REFERENCES "public"."guest_pages"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "guest_pages" ADD CONSTRAINT "guest_pages_project_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "guest_pages" ADD CONSTRAINT "guest_pages_site_visit_fk" FOREIGN KEY ("site_visit_id") REFERENCES "public"."site_visits"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "guest_pages" ADD CONSTRAINT "guest_pages_recipient_fk" FOREIGN KEY ("recipient_user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "guest_pages" ADD CONSTRAINT "guest_pages_created_by_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "guest_pages" ADD CONSTRAINT "guest_pages_revoked_by_fk" FOREIGN KEY ("revoked_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "guest_page_codes_page_idx" ON "guest_page_codes" USING btree ("page_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE UNIQUE INDEX "guest_pages_token_hash_unique" ON "guest_pages" USING btree ("token_hash");--> statement-breakpoint
CREATE INDEX "guest_pages_visit_idx" ON "guest_pages" USING btree ("site_visit_id","recipient_user_id");