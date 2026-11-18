CREATE TABLE "report_requests" (
	"id" uuid PRIMARY KEY NOT NULL,
	"project_id" uuid NOT NULL,
	"requested_from_role" text NOT NULL,
	"kind" text NOT NULL,
	"period_start" date NOT NULL,
	"period_end" date NOT NULL,
	"due_date" date NOT NULL,
	"note" text,
	"status" text DEFAULT 'open' NOT NULL,
	"skip_reason" text,
	"decided_by" uuid,
	"decided_at" timestamp with time zone,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "report_requests_role_check" CHECK ("report_requests"."requested_from_role" IN ('contractor_representative', 'clerk_of_works')),
	CONSTRAINT "report_requests_kind_check" CHECK ("report_requests"."kind" IN ('weekly', 'biweekly', 'monthly', 'special')),
	CONSTRAINT "report_requests_status_check" CHECK ("report_requests"."status" IN ('open', 'submitted', 'skipped', 'cancelled')),
	CONSTRAINT "report_requests_period_check" CHECK ("report_requests"."period_end" >= "report_requests"."period_start"),
	CONSTRAINT "report_requests_skip_check" CHECK ("report_requests"."status" <> 'skipped' OR length(btrim(coalesce("report_requests"."skip_reason", ''))) >= 3)
);
--> statement-breakpoint
ALTER TABLE "progress_reports" ADD COLUMN "request_id" uuid;--> statement-breakpoint
ALTER TABLE "report_requests" ADD CONSTRAINT "report_requests_project_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "report_requests" ADD CONSTRAINT "report_requests_created_by_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "report_requests" ADD CONSTRAINT "report_requests_decided_by_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "report_requests_project_status_idx" ON "report_requests" USING btree ("project_id","status");--> statement-breakpoint
ALTER TABLE "progress_reports" ADD CONSTRAINT "progress_reports_request_fk" FOREIGN KEY ("request_id") REFERENCES "public"."report_requests"("id") ON DELETE restrict ON UPDATE no action;