CREATE TABLE "access_links" (
	"id" uuid PRIMARY KEY NOT NULL,
	"token_hash" text NOT NULL,
	"project_id" uuid NOT NULL,
	"recipient_user_id" uuid NOT NULL,
	"record_type" text NOT NULL,
	"record_id" uuid NOT NULL,
	"purpose" text DEFAULT 'view' NOT NULL,
	"delivery_id" uuid,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"revoked_at" timestamp with time zone,
	"revoked_by" uuid,
	"last_opened_at" timestamp with time zone,
	"open_count" integer DEFAULT 0 NOT NULL,
	"renewal_requested_at" timestamp with time zone,
	CONSTRAINT "access_links_record_type_check" CHECK ("access_links"."record_type" IN ('instruction')),
	CONSTRAINT "access_links_purpose_check" CHECK ("access_links"."purpose" IN ('view')),
	CONSTRAINT "access_links_open_count_check" CHECK ("access_links"."open_count" >= 0)
);
--> statement-breakpoint
ALTER TABLE "access_links" ADD CONSTRAINT "access_links_project_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "access_links" ADD CONSTRAINT "access_links_recipient_fk" FOREIGN KEY ("recipient_user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "access_links" ADD CONSTRAINT "access_links_created_by_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "access_links" ADD CONSTRAINT "access_links_revoked_by_fk" FOREIGN KEY ("revoked_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "access_links_token_hash_unique" ON "access_links" USING btree ("token_hash");--> statement-breakpoint
CREATE INDEX "access_links_record_idx" ON "access_links" USING btree ("record_type","record_id");--> statement-breakpoint
CREATE INDEX "access_links_delivery_idx" ON "access_links" USING btree ("delivery_id") WHERE "access_links"."delivery_id" IS NOT NULL;