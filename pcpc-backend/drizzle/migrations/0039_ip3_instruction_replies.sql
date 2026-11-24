CREATE TABLE "instruction_replies" (
	"id" uuid PRIMARY KEY NOT NULL,
	"project_id" uuid NOT NULL,
	"instruction_id" uuid NOT NULL,
	"type" text NOT NULL,
	"body" text NOT NULL,
	"amount" numeric(14, 2),
	"new_due_date" date,
	"status" text DEFAULT 'pending' NOT NULL,
	"author_user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "instruction_replies_type_check" CHECK ("instruction_replies"."type" IN ('revision', 'information', 'cost_change', 'time_change')),
	CONSTRAINT "instruction_replies_status_check" CHECK ("instruction_replies"."status" IN ('pending', 'accepted', 'declined', 'needs_info'))
);
--> statement-breakpoint
CREATE TABLE "instruction_reply_reviews" (
	"id" uuid PRIMARY KEY NOT NULL,
	"reply_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"required" boolean DEFAULT false NOT NULL,
	"decision" text,
	"note" text,
	"decided_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "instruction_reply_reviews_decision_check" CHECK ("instruction_reply_reviews"."decision" IS NULL OR "instruction_reply_reviews"."decision" IN ('accepted', 'declined', 'needs_info'))
);
--> statement-breakpoint
ALTER TABLE "instruction_replies" ADD CONSTRAINT "instruction_replies_instruction_fk" FOREIGN KEY ("instruction_id") REFERENCES "public"."instructions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "instruction_replies" ADD CONSTRAINT "instruction_replies_author_fk" FOREIGN KEY ("author_user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "instruction_reply_reviews" ADD CONSTRAINT "instruction_reply_reviews_reply_fk" FOREIGN KEY ("reply_id") REFERENCES "public"."instruction_replies"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "instruction_reply_reviews" ADD CONSTRAINT "instruction_reply_reviews_user_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "instruction_replies_instruction_idx" ON "instruction_replies" USING btree ("instruction_id");--> statement-breakpoint
CREATE UNIQUE INDEX "instruction_reply_reviews_reply_user_unique" ON "instruction_reply_reviews" USING btree ("reply_id","user_id");