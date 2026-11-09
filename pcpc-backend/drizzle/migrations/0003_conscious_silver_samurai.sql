CREATE TABLE "instructions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"project_id" uuid NOT NULL,
	"reference" text NOT NULL,
	"site_visit_id" uuid,
	"observation_id" uuid,
	"title" text NOT NULL,
	"body" text NOT NULL,
	"priority" text DEFAULT 'medium' NOT NULL,
	"due_date" date,
	"status" text DEFAULT 'draft' NOT NULL,
	"discipline_id" uuid,
	"assigned_project_organisation_id" uuid,
	"visibility" text DEFAULT 'contractor' NOT NULL,
	"created_by" uuid NOT NULL,
	"issued_by" uuid,
	"issued_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "instructions_priority_check" CHECK ("instructions"."priority" IN ('low', 'medium', 'high', 'critical')),
	CONSTRAINT "instructions_status_check" CHECK ("instructions"."status" IN ('draft', 'issued', 'acknowledged', 'in_progress', 'submitted_for_verification', 'completed', 'on_hold', 'withdrawn', 'reopened')),
	CONSTRAINT "instructions_visibility_check" CHECK ("instructions"."visibility" IN ('internal', 'contractor', 'client'))
);
--> statement-breakpoint
CREATE TABLE "observations" (
	"id" uuid PRIMARY KEY NOT NULL,
	"project_id" uuid NOT NULL,
	"reference" text NOT NULL,
	"site_visit_id" uuid,
	"description" text NOT NULL,
	"location_text" text,
	"discipline_id" uuid,
	"visibility" text DEFAULT 'internal' NOT NULL,
	"recorded_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "observations_visibility_check" CHECK ("observations"."visibility" IN ('internal', 'contractor', 'client'))
);
--> statement-breakpoint
CREATE TABLE "site_visit_attendees" (
	"site_visit_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"attendance" text DEFAULT 'invited' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "site_visit_attendees_pk" PRIMARY KEY("site_visit_id","user_id"),
	CONSTRAINT "site_visit_attendees_status_check" CHECK ("site_visit_attendees"."attendance" IN ('invited', 'attended', 'absent'))
);
--> statement-breakpoint
CREATE TABLE "site_visits" (
	"id" uuid PRIMARY KEY NOT NULL,
	"project_id" uuid NOT NULL,
	"reference" text NOT NULL,
	"visit_type" text DEFAULT 'routine' NOT NULL,
	"status" text DEFAULT 'requested' NOT NULL,
	"purpose" text NOT NULL,
	"location_text" text,
	"construction_stage" text,
	"scheduled_at" timestamp with time zone,
	"requested_by" uuid NOT NULL,
	"decided_by" uuid,
	"decided_at" timestamp with time zone,
	"decision_reason" text,
	"completed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "site_visits_type_check" CHECK ("site_visits"."visit_type" IN ('scheduled', 'routine', 'random', 'emergency', 'contractor_requested', 'cow_requested', 'stage_inspection', 'follow_up', 'final_inspection')),
	CONSTRAINT "site_visits_status_check" CHECK ("site_visits"."status" IN ('requested', 'approved', 'rejected', 'completed', 'cancelled'))
);
--> statement-breakpoint
ALTER TABLE "instructions" ADD CONSTRAINT "instructions_project_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "instructions" ADD CONSTRAINT "instructions_site_visit_fk" FOREIGN KEY ("site_visit_id") REFERENCES "public"."site_visits"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "instructions" ADD CONSTRAINT "instructions_observation_fk" FOREIGN KEY ("observation_id") REFERENCES "public"."observations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "instructions" ADD CONSTRAINT "instructions_discipline_fk" FOREIGN KEY ("discipline_id") REFERENCES "public"."disciplines"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "instructions" ADD CONSTRAINT "instructions_assigned_org_fk" FOREIGN KEY ("assigned_project_organisation_id") REFERENCES "public"."project_organisations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "instructions" ADD CONSTRAINT "instructions_created_by_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "instructions" ADD CONSTRAINT "instructions_issued_by_fk" FOREIGN KEY ("issued_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "observations" ADD CONSTRAINT "observations_project_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "observations" ADD CONSTRAINT "observations_site_visit_fk" FOREIGN KEY ("site_visit_id") REFERENCES "public"."site_visits"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "observations" ADD CONSTRAINT "observations_discipline_fk" FOREIGN KEY ("discipline_id") REFERENCES "public"."disciplines"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "observations" ADD CONSTRAINT "observations_recorded_by_fk" FOREIGN KEY ("recorded_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "site_visit_attendees" ADD CONSTRAINT "site_visit_attendees_visit_fk" FOREIGN KEY ("site_visit_id") REFERENCES "public"."site_visits"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "site_visit_attendees" ADD CONSTRAINT "site_visit_attendees_user_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "site_visits" ADD CONSTRAINT "site_visits_project_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "site_visits" ADD CONSTRAINT "site_visits_requested_by_fk" FOREIGN KEY ("requested_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "site_visits" ADD CONSTRAINT "site_visits_decided_by_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "instructions_project_reference_unique" ON "instructions" USING btree ("project_id","reference");--> statement-breakpoint
CREATE INDEX "instructions_project_status_idx" ON "instructions" USING btree ("project_id","status");--> statement-breakpoint
CREATE INDEX "instructions_observation_idx" ON "instructions" USING btree ("observation_id");--> statement-breakpoint
CREATE UNIQUE INDEX "observations_project_reference_unique" ON "observations" USING btree ("project_id","reference");--> statement-breakpoint
CREATE INDEX "observations_project_idx" ON "observations" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "observations_site_visit_idx" ON "observations" USING btree ("site_visit_id");--> statement-breakpoint
CREATE UNIQUE INDEX "site_visits_project_reference_unique" ON "site_visits" USING btree ("project_id","reference");--> statement-breakpoint
CREATE INDEX "site_visits_project_status_idx" ON "site_visits" USING btree ("project_id","status");