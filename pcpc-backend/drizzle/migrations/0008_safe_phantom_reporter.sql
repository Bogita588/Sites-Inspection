CREATE TABLE "extension_requests" (
	"id" uuid PRIMARY KEY NOT NULL,
	"project_id" uuid NOT NULL,
	"reference" text NOT NULL,
	"requested_by" uuid NOT NULL,
	"requested_days" integer NOT NULL,
	"reason" text NOT NULL,
	"status" text DEFAULT 'requested' NOT NULL,
	"visibility" text DEFAULT 'contractor' NOT NULL,
	"granted_days" integer,
	"decision_reason" text,
	"decided_by" uuid,
	"decided_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "extension_requests_status_check" CHECK ("extension_requests"."status" IN ('requested', 'granted', 'declined', 'withdrawn')),
	CONSTRAINT "extension_requests_visibility_check" CHECK ("extension_requests"."visibility" IN ('internal', 'contractor', 'client', 'all_parties')),
	CONSTRAINT "extension_requests_requested_days_check" CHECK ("extension_requests"."requested_days" BETWEEN 1 AND 730),
	CONSTRAINT "extension_requests_granted_days_check" CHECK (("extension_requests"."status" = 'granted' AND "extension_requests"."granted_days" BETWEEN 1 AND 730) OR ("extension_requests"."status" <> 'granted' AND "extension_requests"."granted_days" IS NULL)),
	CONSTRAINT "extension_requests_decided_check" CHECK ("extension_requests"."status" IN ('requested', 'withdrawn') OR ("extension_requests"."decided_by" IS NOT NULL AND "extension_requests"."decided_at" IS NOT NULL))
);
--> statement-breakpoint
CREATE TABLE "progress_recommendations" (
	"id" uuid PRIMARY KEY NOT NULL,
	"project_id" uuid NOT NULL,
	"report_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"stance" text NOT NULL,
	"comment" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "progress_recommendations_stance_check" CHECK ("progress_recommendations"."stance" IN ('agree', 'query')),
	CONSTRAINT "progress_recommendations_query_comment_check" CHECK ("progress_recommendations"."stance" <> 'query' OR length(btrim(coalesce("progress_recommendations"."comment", ''))) >= 3)
);
--> statement-breakpoint
CREATE TABLE "progress_reports" (
	"id" uuid PRIMARY KEY NOT NULL,
	"project_id" uuid NOT NULL,
	"reference" text NOT NULL,
	"author_organisation_role" text NOT NULL,
	"period_start" date NOT NULL,
	"period_end" date NOT NULL,
	"narrative" text DEFAULT '' NOT NULL,
	"reported_percent" numeric(5, 2),
	"work_items" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"delays_constraints" text,
	"status" text DEFAULT 'draft' NOT NULL,
	"visibility" text NOT NULL,
	"verified_percent" numeric(5, 2),
	"verification_reason" text,
	"decision_reason" text,
	"decided_by" uuid,
	"decided_at" timestamp with time zone,
	"submitted_at" timestamp with time zone,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "progress_reports_status_check" CHECK ("progress_reports"."status" IN ('draft', 'submitted', 'returned', 'signed_off')),
	CONSTRAINT "progress_reports_visibility_check" CHECK ("progress_reports"."visibility" IN ('internal', 'contractor', 'client', 'all_parties')),
	CONSTRAINT "progress_reports_author_role_check" CHECK ("progress_reports"."author_organisation_role" IN ('client', 'contractor', 'consultant')),
	CONSTRAINT "progress_reports_period_check" CHECK ("progress_reports"."period_end" >= "progress_reports"."period_start"),
	CONSTRAINT "progress_reports_reported_percent_check" CHECK ("progress_reports"."reported_percent" IS NULL OR ("progress_reports"."reported_percent" >= 0 AND "progress_reports"."reported_percent" <= 100)),
	CONSTRAINT "progress_reports_verified_percent_check" CHECK ("progress_reports"."verified_percent" IS NULL OR ("progress_reports"."verified_percent" >= 0 AND "progress_reports"."verified_percent" <= 100)),
	CONSTRAINT "progress_reports_sent_percent_check" CHECK ("progress_reports"."status" IN ('draft', 'returned') OR "progress_reports"."reported_percent" IS NOT NULL),
	CONSTRAINT "progress_reports_signed_off_check" CHECK ("progress_reports"."status" <> 'signed_off' OR ("progress_reports"."verified_percent" IS NOT NULL AND "progress_reports"."decided_by" IS NOT NULL AND "progress_reports"."decided_at" IS NOT NULL))
);
--> statement-breakpoint
ALTER TABLE "attachments" DROP CONSTRAINT "attachments_entity_type_check";--> statement-breakpoint
ALTER TABLE "reference_counters" DROP CONSTRAINT "reference_counters_record_type_check";--> statement-breakpoint
ALTER TABLE "extension_requests" ADD CONSTRAINT "extension_requests_project_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "extension_requests" ADD CONSTRAINT "extension_requests_requested_by_fk" FOREIGN KEY ("requested_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "extension_requests" ADD CONSTRAINT "extension_requests_decided_by_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "progress_recommendations" ADD CONSTRAINT "progress_recommendations_project_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "progress_recommendations" ADD CONSTRAINT "progress_recommendations_report_fk" FOREIGN KEY ("report_id") REFERENCES "public"."progress_reports"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "progress_recommendations" ADD CONSTRAINT "progress_recommendations_user_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "progress_reports" ADD CONSTRAINT "progress_reports_project_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "progress_reports" ADD CONSTRAINT "progress_reports_created_by_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "progress_reports" ADD CONSTRAINT "progress_reports_decided_by_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "extension_requests_project_reference_unique" ON "extension_requests" USING btree ("project_id","reference");--> statement-breakpoint
CREATE INDEX "extension_requests_project_status_idx" ON "extension_requests" USING btree ("project_id","status");--> statement-breakpoint
CREATE INDEX "progress_recommendations_report_idx" ON "progress_recommendations" USING btree ("report_id");--> statement-breakpoint
CREATE UNIQUE INDEX "progress_reports_project_reference_unique" ON "progress_reports" USING btree ("project_id","reference");--> statement-breakpoint
CREATE INDEX "progress_reports_project_status_idx" ON "progress_reports" USING btree ("project_id","status");--> statement-breakpoint
ALTER TABLE "attachments" ADD CONSTRAINT "attachments_entity_type_check" CHECK ("attachments"."entity_type" IN ('observation', 'instruction', 'defect', 'document_revision', 'site_visit', 'progress_report', 'extension_request'));--> statement-breakpoint
ALTER TABLE "reference_counters" ADD CONSTRAINT "reference_counters_record_type_check" CHECK ("reference_counters"."record_type" IN ('site_visit', 'instruction', 'defect', 'observation', 'document', 'meeting', 'progress_report', 'extension_request'));