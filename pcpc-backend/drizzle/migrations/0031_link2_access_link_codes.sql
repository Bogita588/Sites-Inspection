CREATE TABLE "access_link_codes" (
	"id" uuid PRIMARY KEY NOT NULL,
	"link_id" uuid NOT NULL,
	"code_hash" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"used_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "access_link_codes_attempts_check" CHECK ("access_link_codes"."attempts" >= 0)
);
--> statement-breakpoint
ALTER TABLE "access_link_codes" ADD CONSTRAINT "access_link_codes_link_fk" FOREIGN KEY ("link_id") REFERENCES "public"."access_links"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "access_link_codes_link_idx" ON "access_link_codes" USING btree ("link_id","created_at" DESC NULLS LAST);