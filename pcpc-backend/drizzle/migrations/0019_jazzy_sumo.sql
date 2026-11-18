CREATE TABLE "project_slug_history" (
	"slug" text PRIMARY KEY NOT NULL,
	"project_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "slug" text;--> statement-breakpoint
-- Every existing project gets the address of its name; projects with the same name get -2, -3... in the order they were created.
UPDATE "projects" p SET "slug" = CASE WHEN r.n = 1 THEN r.base ELSE r.base || '-' || r.n END
FROM (
	SELECT id, base, row_number() OVER (PARTITION BY base ORDER BY created_at, id) AS n
	FROM (
		SELECT id, created_at,
			coalesce(nullif(trim(both '-' from regexp_replace(lower(name), '[^a-z0-9]+', '-', 'g')), ''), 'project') AS base
		FROM "projects"
	) b
) r
WHERE p.id = r.id;--> statement-breakpoint
ALTER TABLE "projects" ALTER COLUMN "slug" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "project_slug_history" ADD CONSTRAINT "project_slug_history_project_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "projects_slug_unique" ON "projects" USING btree ("slug");
