# Drop 3: the Clerk of Works, project managers and simpler instructions

**Apply Drop 2 first** (and commit it). This drop builds on it and has its own migration.

## What it delivers

| Area | As built |
|---|---|
| Clerk of Works | Works for **PLENG** and is placed under the **client's organisation** on the project, so they keep the client-side view and permissions. Placing them under any other organisation is refused, and a contractor's person cannot be one. The add-person form picks the client's organisation for them. |
| Project reference | **Generated** (PRJ-0001, PRJ-0002...). The new-project form no longer asks for one, and one that is sent is ignored. Existing projects keep theirs. |
| Changing the project manager | An **administrator-only** action on the Team page, with a required reason. The chosen person must already be a consultant on the project. The previous manager **stays on as a consultant**, the project always has exactly one manager, and it can be handed back. It is audited. |
| "May be PM" | **Removed**: no setting, no rule, no column. |
| Instruction title | **Optional.** Left empty, it is the first line of what the contractor must do (shortened to 80 characters). |
| Instruction priority | **Removed** from forms, lists, filters, the API and the database. The deadline is the only measure of urgency. |
| Editing | An issued instruction can be **edited until the contractor acknowledges it**, by the person who wrote it or the project manager, with a **reason**. It shows **"Edited ×n"**, and the history keeps the original wording. |
| After acknowledgement | It can **never be edited**. The author issues a **follow-up instruction**, linked to the first, which starts from the same type. Each shows the other ("Follows up INS-0001", "Follow-ups: INS-0002"). |
| The client | May open an inspection and record observations. They never write or issue instructions. |

## The database change

| Statement | Count |
|---|---:|
| `CREATE SEQUENCE` (the project reference numbers) | 1 |
| `ADD COLUMN` (`instructions.follows_instruction_id`) | 1 |
| `ADD CONSTRAINT` (that column's foreign key) | 1 |
| `CREATE INDEX` (on that column) | 1 |
| `DROP CONSTRAINT` (the priority check) | 1 |
| `DROP COLUMN` (`instructions.priority`, `disciplines.may_be_pm`) | 2 |
| `CREATE TABLE`, `DROP TABLE`, `RENAME` | 0 |

**Stored priorities and "may be PM" flags are discarded.** A reference copy of the SQL is in `docs/drop-3-expected-migration.sql`.

> If `pnpm db:generate` asks whether `follows_instruction_id` is "created or renamed from another column", choose **create column** (the first option, just press Enter).

## Applying it on a development computer

Apply Drop 2 first. Then, in `pcpc-backend` (close any dev server first):

```bash
git status && git pull
tar -xzf ~/Downloads/pcpc-backend-drop-3.tar.gz
git --no-pager diff --stat | tail -50
pnpm db:generate
```

Check the new migration file (use its real name):

```bash
f=drizzle/migrations/<the new file>
echo "CREATE SEQUENCE: $(grep -c 'CREATE SEQUENCE' $f)  (expect 1)"
echo "ADD COLUMN:      $(grep -c 'ADD COLUMN' $f)  (expect 1)"
echo "ADD CONSTRAINT:  $(grep -c 'ADD CONSTRAINT' $f)  (expect 1)"
echo "CREATE INDEX:    $(grep -c 'CREATE INDEX' $f)  (expect 1)"
echo "DROP CONSTRAINT: $(grep -c 'DROP CONSTRAINT' $f)  (expect 1)"
echo "DROP COLUMN:     $(grep -c 'DROP COLUMN' $f)  (expect 2)"
echo "CREATE/DROP TABLE, RENAME: $(grep -ciE 'CREATE TABLE|DROP TABLE|RENAME' $f)  (expect 0)"
```

If the counts match:

```bash
pnpm db:migrate && pnpm db:seed
pnpm verify && git add src tests docs drizzle scripts deploy && git commit -m "feat: clerk of works under PLENG, generated references, change project manager, optional title, no priority, edit before acknowledgement and follow-ups"
```

`pnpm verify` should report **41 test files and 413 tests**. In `pcpc-frontend`:

```bash
git status && git pull
tar -xzf ~/Downloads/pcpc-frontend-drop-3.tar.gz
rm -rf .next
pnpm verify && git add app components lib tests types && git commit -m "feat: change project manager, edit and follow up instructions, no priority, optional title, generated project reference"
```

It should report **39 test files and 347 tests**, then build.

Your local demo data still has the older model. To see this drop properly, reset it: `docker compose down -v && docker compose up -d --wait && pnpm db:migrate && pnpm db:seed && pnpm demo:seed --password '<a local password>'`.

## Putting it on the server

Nothing from Drops 1, 2 or 3 is on the server yet. Deploy them **together, once**, using the steps in `docs/drop-2-instructions-and-verification.md` (backup first, then `docker compose build api && ./migrate.sh && ./db-init.sh after && ./seed.sh && docker compose up -d`).

## Decisions I made without your opinion

| Decision | Why |
|---|---|
| The Clerk of Works is **not a separate flag**: the PLENG person is placed under the client's organisation on the project | That is exactly what gives the client-side view, and it needed no new setting |
| Who may edit: **the author, or the project manager** | A different consultant cannot rewrite someone else's order |
| **A follow-up needs an issued instruction** to follow (not a draft) | A draft can simply be edited |
| The follow-up **starts from the same type and BOQ flag** | Saves retyping, and can be changed |
| When the project manager changes, the **previous one becomes a consultant** (not removed) | No history or access is lost. If you want temporary cover instead, say so |
| The client opens inspections and records observations | I read "provide an option for the client" this way |
| The new project manager must **already be a consultant on the project** | The administrator adds them first if not |

## Known gaps

| Gap | Where |
|---|---|
| There is no Pause or Resume button | A later increment |
| The main consultant cannot be recorded as present at an inspection | To decide |
| Editing an observation, and editing a draft instruction, have no screens | A later increment |
| Your new layout (projects home with a schedule, a project dashboard with its own menu) | **Drop 4**, next |
| Notifications, Close Project, offline capture, dashboard and reports | Later waves |

## Expected size of each backend change

| File | Added | Removed |
|---|---:|---:|
| `scripts/showcase-setup.mjs` | 11 | 9 |
| `src/database/schema/disciplines.ts` | 1 | 3 |
| `src/database/schema/projects.ts` | 4 | 1 |
| `src/database/schema/site-operations.ts` | 5 | 3 |
| `src/database/scripts/seed-demo.ts` | 2 | 2 |
| `src/database/seeds/config/permissions.catalog.ts` | 2 | 1 |
| `src/database/seeds/config/role-permissions.config.ts` | 3 | 2 |
| `src/features/disciplines/disciplines.repository.ts` | 1 | 1 |
| `src/features/disciplines/disciplines.service.ts` | 3 | 4 |
| `src/features/disciplines/disciplines.validation.ts` | 0 | 3 |
| `src/features/projects/projects.controller.ts` | 5 | 1 |
| `src/features/projects/projects.repository.ts` | 15 | 2 |
| `src/features/projects/projects.routes.ts` | 10 | 1 |
| `src/features/projects/projects.service.ts` | 46 | 7 |
| `src/features/projects/projects.validation.ts` | 8 | 1 |
| `src/features/sim/sim.validation.ts` | 3 | 3 |
| `src/features/site-instructions/site-instructions.service.ts` | 24 | 12 |
| `src/features/site-instructions/site-instructions.validation.ts` | 6 | 7 |
| `src/shared/constants/database.ts` | 11 | 13 |
| `tests/database/boq-and-category.db.test.ts` | 0 | 25 |
| `tests/database/clerk-manager-and-instruction-basics.db.test.ts` | 180 | 0 |
| `tests/database/disciplines.db.test.ts` | 15 | 36 |
| `tests/database/editing.db.test.ts` | 21 | 7 |
| `tests/database/governance.db.test.ts` | 20 | 12 |
| `tests/database/project-setup.db.test.ts` | 8 | 5 |
| `tests/database/sim.db.test.ts` | 6 | 6 |
| `tests/database/site-operations.db.test.ts` | 13 | 8 |
| `tests/setup/fixture.ts` | 3 | 2 |
| `tests/unit/role-permissions-config.test.ts` | 14 | 6 |


## Expected size of each frontend change

| File | Added | Removed |
|---|---:|---:|
| `app/(app)/administration/disciplines/page.tsx` | 3 | 4 |
| `app/(app)/projects/[projectId]/instructions/page.tsx` | 5 | 3 |
| `app/(app)/projects/[projectId]/team/page.tsx` | 16 | 2 |
| `components/admin/AddMemberDialog.tsx` | 14 | 3 |
| `components/admin/ChangeManagerDialog.tsx` | 65 | 0 |
| `components/admin/DisciplineDialog.tsx` | 2 | 8 |
| `components/admin/NewProjectDialog.tsx` | 2 | 7 |
| `components/inspection/EditInstructionDialog.tsx` | 98 | 0 |
| `components/inspection/InstructionsView.tsx` | 86 | 71 |
| `components/sim/SimEntries.tsx` | 0 | 3 |
| `components/sim/SimEntryForm.tsx` | 7 | 15 |
| `lib/adapters.ts` | 2 | 1 |
| `lib/format.ts` | 0 | 15 |
| `lib/instruction-types.ts` | 10 | 12 |
| `lib/queries.ts` | 24 | 6 |
| `lib/sim.ts` | 3 | 9 |
| `tests/adapters.test.ts` | 1 | 1 |
| `tests/admin-dialogs.test.tsx` | 9 | 5 |
| `tests/change-manager-and-clerk.test.tsx` | 110 | 0 |
| `tests/discipline-dialog.test.tsx` | 7 | 13 |
| `tests/instruction-verification.test.tsx` | 81 | 13 |
| `tests/new-project-session.test.tsx` | 0 | 1 |
| `tests/shared-records-visible.test.tsx` | 1 | 0 |
| `tests/sim-entry-form.test.tsx` | 6 | 7 |
| `tests/sim-rules.test.ts` | 10 | 13 |
| `tests/team-page.test.tsx` | 13 | 1 |
| `types/api.ts` | 4 | 6 |
| `types/view.ts` | 5 | 3 |

