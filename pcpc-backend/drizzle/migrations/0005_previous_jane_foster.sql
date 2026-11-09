CREATE TABLE "user_tokens" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"purpose" text NOT NULL,
	"token_hash" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"used_at" timestamp with time zone,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_tokens_purpose_check" CHECK ("user_tokens"."purpose" IN ('invite', 'password_reset'))
);
--> statement-breakpoint
CREATE TABLE "document_revisions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"document_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"revision_number" integer NOT NULL,
	"revision_label" text,
	"status" text DEFAULT 'for_review' NOT NULL,
	"is_current" boolean DEFAULT false NOT NULL,
	"decided_by" uuid,
	"decided_at" timestamp with time zone,
	"decision_comment" text,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "document_revisions_status_check" CHECK ("document_revisions"."status" IN ('for_review', 'approved', 'superseded', 'rejected')),
	CONSTRAINT "document_revisions_current_is_approved_check" CHECK (NOT "document_revisions"."is_current" OR "document_revisions"."status" = 'approved')
);
--> statement-breakpoint
CREATE TABLE "documents" (
	"id" uuid PRIMARY KEY NOT NULL,
	"project_id" uuid NOT NULL,
	"reference" text NOT NULL,
	"category" text NOT NULL,
	"title" text NOT NULL,
	"discipline_id" uuid,
	"visibility" text DEFAULT 'contractor' NOT NULL,
	"last_revision_number" integer DEFAULT 0 NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "documents_category_check" CHECK ("documents"."category" IN ('architectural_drawing', 'structural_drawing', 'services_drawing', 'specification', 'boq', 'contract', 'tender_document', 'test_certificate', 'laboratory_report', 'contractor_submission', 'cow_report', 'meeting_minutes', 'variation_document', 'valuation_document', 'completion_document', 'other')),
	CONSTRAINT "documents_visibility_check" CHECK ("documents"."visibility" IN ('internal', 'contractor', 'client'))
);
--> statement-breakpoint
CREATE TABLE "instruction_responses" (
	"id" uuid PRIMARY KEY NOT NULL,
	"instruction_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"body" text NOT NULL,
	"author_user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "instruction_responses_kind_check" CHECK ("instruction_responses"."kind" IN ('response', 'clarification_request', 'clarification_reply'))
);
--> statement-breakpoint
CREATE TABLE "meeting_attendees" (
	"meeting_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"attendance" text DEFAULT 'invited' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "meeting_attendees_pk" PRIMARY KEY("meeting_id","user_id"),
	CONSTRAINT "meeting_attendees_status_check" CHECK ("meeting_attendees"."attendance" IN ('invited', 'attended', 'absent'))
);
--> statement-breakpoint
CREATE TABLE "meeting_items" (
	"id" uuid PRIMARY KEY NOT NULL,
	"meeting_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"description" text NOT NULL,
	"owner_user_id" uuid,
	"due_date" date,
	"status" text NOT NULL,
	"linked_instruction_id" uuid,
	"completed_at" timestamp with time zone,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "meeting_items_kind_check" CHECK ("meeting_items"."kind" IN ('decision', 'action')),
	CONSTRAINT "meeting_items_status_check" CHECK ("meeting_items"."status" IN ('recorded', 'open', 'done', 'cancelled')),
	CONSTRAINT "meeting_items_kind_status_check" CHECK (("meeting_items"."kind" = 'decision' AND "meeting_items"."status" = 'recorded') OR ("meeting_items"."kind" = 'action' AND "meeting_items"."status" IN ('open', 'done', 'cancelled')))
);
--> statement-breakpoint
CREATE TABLE "meetings" (
	"id" uuid PRIMARY KEY NOT NULL,
	"project_id" uuid NOT NULL,
	"reference" text NOT NULL,
	"meeting_type" text NOT NULL,
	"title" text NOT NULL,
	"scheduled_at" timestamp with time zone NOT NULL,
	"location_text" text,
	"chair_user_id" uuid,
	"agenda" text,
	"minutes" text,
	"status" text DEFAULT 'scheduled' NOT NULL,
	"visibility" text DEFAULT 'contractor' NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "meetings_type_check" CHECK ("meetings"."meeting_type" IN ('site', 'progress', 'technical_coordination', 'client', 'contractor', 'design_review', 'handover')),
	CONSTRAINT "meetings_status_check" CHECK ("meetings"."status" IN ('scheduled', 'held', 'minutes_issued', 'cancelled')),
	CONSTRAINT "meetings_visibility_check" CHECK ("meetings"."visibility" IN ('internal', 'contractor', 'client'))
);
--> statement-breakpoint
ALTER TABLE "attachments" DROP CONSTRAINT "attachments_entity_type_check";--> statement-breakpoint
ALTER TABLE "reference_counters" DROP CONSTRAINT "reference_counters_record_type_check";--> statement-breakpoint
ALTER TABLE "user_tokens" ADD CONSTRAINT "user_tokens_user_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_tokens" ADD CONSTRAINT "user_tokens_created_by_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_revisions" ADD CONSTRAINT "document_revisions_document_fk" FOREIGN KEY ("document_id") REFERENCES "public"."documents"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_revisions" ADD CONSTRAINT "document_revisions_project_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_revisions" ADD CONSTRAINT "document_revisions_decided_by_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_revisions" ADD CONSTRAINT "document_revisions_created_by_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_project_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_discipline_fk" FOREIGN KEY ("discipline_id") REFERENCES "public"."disciplines"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_created_by_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "instruction_responses" ADD CONSTRAINT "instruction_responses_instruction_fk" FOREIGN KEY ("instruction_id") REFERENCES "public"."instructions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "instruction_responses" ADD CONSTRAINT "instruction_responses_project_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "instruction_responses" ADD CONSTRAINT "instruction_responses_author_fk" FOREIGN KEY ("author_user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meeting_attendees" ADD CONSTRAINT "meeting_attendees_meeting_fk" FOREIGN KEY ("meeting_id") REFERENCES "public"."meetings"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meeting_attendees" ADD CONSTRAINT "meeting_attendees_user_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meeting_items" ADD CONSTRAINT "meeting_items_meeting_fk" FOREIGN KEY ("meeting_id") REFERENCES "public"."meetings"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meeting_items" ADD CONSTRAINT "meeting_items_project_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meeting_items" ADD CONSTRAINT "meeting_items_owner_fk" FOREIGN KEY ("owner_user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meeting_items" ADD CONSTRAINT "meeting_items_instruction_fk" FOREIGN KEY ("linked_instruction_id") REFERENCES "public"."instructions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meeting_items" ADD CONSTRAINT "meeting_items_created_by_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meetings" ADD CONSTRAINT "meetings_project_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meetings" ADD CONSTRAINT "meetings_chair_fk" FOREIGN KEY ("chair_user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meetings" ADD CONSTRAINT "meetings_created_by_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "user_tokens_token_hash_unique" ON "user_tokens" USING btree ("token_hash");--> statement-breakpoint
CREATE INDEX "user_tokens_user_idx" ON "user_tokens" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "document_revisions_number_unique" ON "document_revisions" USING btree ("document_id","revision_number");--> statement-breakpoint
CREATE UNIQUE INDEX "document_revisions_one_current_unique" ON "document_revisions" USING btree ("document_id") WHERE "document_revisions"."is_current";--> statement-breakpoint
CREATE INDEX "document_revisions_document_idx" ON "document_revisions" USING btree ("document_id");--> statement-breakpoint
CREATE UNIQUE INDEX "documents_project_reference_unique" ON "documents" USING btree ("project_id","reference");--> statement-breakpoint
CREATE INDEX "documents_project_category_idx" ON "documents" USING btree ("project_id","category");--> statement-breakpoint
CREATE INDEX "instruction_responses_instruction_idx" ON "instruction_responses" USING btree ("instruction_id","created_at");--> statement-breakpoint
CREATE INDEX "meeting_items_meeting_idx" ON "meeting_items" USING btree ("meeting_id");--> statement-breakpoint
CREATE INDEX "meeting_items_project_status_idx" ON "meeting_items" USING btree ("project_id","kind","status");--> statement-breakpoint
CREATE UNIQUE INDEX "meetings_project_reference_unique" ON "meetings" USING btree ("project_id","reference");--> statement-breakpoint
CREATE INDEX "meetings_project_status_idx" ON "meetings" USING btree ("project_id","status");--> statement-breakpoint
ALTER TABLE "attachments" ADD CONSTRAINT "attachments_entity_type_check" CHECK ("attachments"."entity_type" IN ('observation', 'instruction', 'defect', 'document_revision'));--> statement-breakpoint
ALTER TABLE "reference_counters" ADD CONSTRAINT "reference_counters_record_type_check" CHECK ("reference_counters"."record_type" IN ('site_visit', 'instruction', 'defect', 'observation', 'document', 'meeting'));