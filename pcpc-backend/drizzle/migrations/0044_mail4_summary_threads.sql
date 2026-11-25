CREATE TABLE "email_preferences" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"thread_mode" text DEFAULT 'inspection' NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "email_preferences_thread_mode_check" CHECK ("email_preferences"."thread_mode" IN ('inspection', 'project', 'separate'))
);
--> statement-breakpoint
ALTER TABLE "alert_preferences" ADD COLUMN "summary_frequency" text DEFAULT 'weekly' NOT NULL;--> statement-breakpoint
ALTER TABLE "email_preferences" ADD CONSTRAINT "email_preferences_user_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "alert_preferences" ADD CONSTRAINT "alert_preferences_summary_frequency_check" CHECK ("alert_preferences"."summary_frequency" IN ('daily', 'weekly'));