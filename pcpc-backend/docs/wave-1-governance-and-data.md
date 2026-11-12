# Wave 1: governance and data foundations

Built from the answers to the gate questions (G1 to G10) and the five decisions confirmed on 11 November 2026.
Everything is **provisional PLENG policy**, kept in configuration so it can change without touching service code.

## What this wave delivers

| Your answer | What now exists |
|---|---|
| G1 BOQ flag | An `affectsBoq` true/false flag on observations, instructions and defects, with a filter (`?affectsBoq=true`). No calculation attached |
| G9 roles | A new permission matrix (below). The **Main Consultant is now a system role**; the **PM creates projects**, adds people and files site instructions |
| G9 emergency visits | Any role on the project may request one with a **mandatory reason**. The project's PM or the main consultant approves it |
| G9 defect rules | A `category` on observations, instructions and defects. **Health and safety defaults to high priority** when no severity or priority is chosen |
| G7 SIM photo | An attachment of kind `sim_page` (a photo or PDF) with an optional page number, on an instruction, observation or defect |
| Videos | MP4, MOV and WebM evidence, with their own 100 MB limit (`MAX_VIDEO_MB`); other files keep 25 MB |
| Decision 4 editing | Observations and defects are editable until closed, with full history. An **issued** instruction changes only by a recorded **amendment** with a reason |
| G3 email switch | A persisted on/off setting that only the administrator can read or change. It is OFF until switched on. Nothing sends email yet (wave 4) |
| Decision 1 | The PM is the only final authority on submissions; consultants and the clerk of works recommend. The permissions exist now (`progress:verify`, `progress:review`); the submission screens come in wave 3 |

## Permission matrix after this wave

Generated from `role-permissions.config.ts`. The per-project role `main_consultant_engineer` still exists (so existing projects and
demo data keep working) and keeps its ability to approve visits. The **system role `main_consultant`** is the intended form.

| What | Admin | Main Consultant (system) | PM | Consultant | CoW | Contractor | Client |
|---|:---:|:---:|:---:|:---:|:---:|:---:|:---:|
| Create projects | yes |  | yes |  |  |  |  |
| Close projects (screen comes in wave 5) |  | yes | yes |  |  |  |  |
| Add people to a project | yes |  | yes |  |  |  |  |
| Look people up | yes |  | yes |  |  |  |  |
| Invite / manage users | yes |  |  |  |  |  |  |
| Email on/off switch | yes |  |  |  |  |  |  |
| Request a visit |  |  | yes | yes | yes | yes | yes |
| Request an emergency visit |  |  | yes | yes | yes | yes | yes |
| Approve any visit |  | yes |  |  |  |  |  |
| Approve an emergency visit |  | yes | yes |  |  |  |  |
| File an instruction |  |  | yes | yes |  |  |  |
| Issue an instruction |  |  | yes | yes |  |  |  |
| Amend an issued instruction |  |  | yes | yes |  |  |  |
| Verify an instruction |  |  |  | yes | yes |  |  |
| Raise a defect |  |  | yes | yes | yes | yes |  |
| Edit any defect |  |  | yes | yes | yes |  |  |
| Assign a defect |  |  | yes | yes |  |  |  |
| Verify a defect |  |  |  | yes | yes |  |  |
| Edit any observation |  |  | yes | yes | yes |  |  |
| Attach a SIM page photo |  |  | yes | yes | yes |  |  |
| Recommend on progress |  |  | yes | yes | yes |  |  |
| Verify progress (final) |  |  | yes |  |  |  |  |
| Approve documents |  | yes | yes | yes |  |  |  |

The main consultant also **sees every project and every record, whatever its visibility**, because a system permission is not limited
by project or audience. The administrator still has no engineering authority.

## Rules worth knowing

* **Visibility is an audience, not a level.** `internal` = PLENG only; `contractor` = PLENG and the contractor; `client` = PLENG and the client,
  **not the contractor**. A record cannot currently be shared with both the client and the contractor. Decide whether that is right.
* **Emergency visits.** The reason is required (at least 10 characters) and is also enforced by a database check. Ordinary visits are
  still approved only by the main consultant (the PM cannot approve them).
* **A PM who creates a project** is placed on it as its project manager, with their own organisation attached as the consultant.
* **Editing.** The author may correct their own wording. Staff with the `*:edit` permission may edit any record and are the only ones who
  may change severity, deadline or visibility. Every edit is a new version with before and after in the history; a stale version is refused
  (409); a save that changes nothing creates nothing.
* **Amending an issued instruction** needs a reason (5+ characters), increments `amendmentCount`, and the reason and the before/after are in the
  history the contractor can read. A draft is edited directly; a completed or withdrawn instruction cannot be amended.
* **The `superseded` instruction status** appears in the requirements but was never added to the workflow. It is still missing.
* **Notifications are not sent yet.** The contractor sees an amendment in the history; the "notify the contractor" part arrives in wave 4.

## API changes (all additive; nothing was removed or renamed)

| Endpoint | Change |
|---|---|
| `POST /projects` | Also allowed for a PM (places them on the project) |
| `GET /users`, `GET /organisations` | Now allowed for a PM |
| `POST /projects/:id/site-visits` | New `emergencyReason` (required for `visitType: "emergency"`) |
| `POST /projects/:id/observations`, `/defects`, `/instructions` | New `category` and `affectsBoq`. `severity` and `priority` are now optional (health and safety defaults to high) |
| `GET` on those three lists | New filters `category` and `affectsBoq` |
| `PATCH /projects/:id/observations/:id` | New. Body has `expectedVersion`, an optional `reason`, and the fields to change |
| `PATCH /projects/:id/defects/:id` | New. Same shape; refused once the defect is closed |
| `POST /projects/:id/instructions/:id/amendments` | New. Needs `reason` and `expectedVersion` |
| `POST /projects/:id/attachments` | New `kind` (`evidence` or `sim_page`) and `simPageNumber`; video types accepted |
| `GET /projects/:id/attachments` | New optional `kind` filter |
| `GET /settings`, `PATCH /settings/email` | New. Administrator only. `{ "enabled": true }` |

## Applying it

On a development computer, in `pcpc-backend`:

```bash
git pull
tar -xzf ~/Downloads/pcpc-backend-wave-1.tar.gz
git diff --stat                     # compare with the expected sizes in the hand-over note; stop if a file differs a lot
pnpm db:generate                    # creates the migration; compare it with docs/wave-1-expected-migration.sql
```

**Before you migrate**, check whether any emergency visit already exists (a development database may have some from testing):

```bash
docker exec pcpc-postgres psql -U pcpc -d pcpc -tAc "select count(*) from site_visits where visit_type='emergency'"
```

If it prints `0`, apply the generated file as it is. If it prints more, open the new `.sql` file and insert this line **immediately before** the line
`ALTER TABLE "system_settings" ADD CONSTRAINT ...` (the first of the constraints), then save:

```sql
UPDATE "site_visits" SET "emergency_reason" = 'Recorded before a reason was required' WHERE "visit_type" = 'emergency' AND length(trim(coalesce("emergency_reason", ''))) < 10;--> statement-breakpoint
```

Then:

```bash
pnpm db:migrate && pnpm db:seed     # the seed adds the new role and permissions
pnpm verify                         # expect 35 test files and 249 tests
git add src tests docs drizzle deploy && git commit -m "feat: wave 1 governance and data foundations"
```

Commit the **`drizzle`** folder: it holds the new migration and its history.

On the server, after you have pushed and pulled (see `deploy/DEPLOYMENT.md`, Part 9):

```bash
cd ~/app/pcpc-backend/deploy && ./backup.sh
docker compose build api
./migrate.sh && ./db-init.sh after   # the five checks must still say ok
docker compose run --rm tools pnpm db:seed
docker compose up -d
```

The seed runs as the restricted database login. This wave only **adds** permissions, which that login may do. A later wave that
**removes** a permission from a role needs the seed to delete, which the restricted login cannot; run it with the migrator login then.

To create a main consultant: `./create-admin.sh main_consultant` (an administrator is still just `./create-admin.sh`).

Optional new setting: `MAX_VIDEO_MB` (default 100) in the server's `.env`.

## What this wave does not do (and where it goes)

| Not in this wave | Wave |
|---|---|
| The unified capture form and the dashboard sections; screens for the BOQ flag, category, editing and amendments | 2 |
| Field reports, progress and extension of time (the PM verifies); recommendation workflow | 3 |
| Notifications, the email provider and the dev override to your own address, reminders | 4 |
| The Close Project action, notification of participants, the archive | 5 |
| Offline capture and sync | 6 |
| Real per-visitor rate limiting, monitoring, retention rules | 7 |
