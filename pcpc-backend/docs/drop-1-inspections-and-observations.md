# Drop 1: inspections and observations

Built on the decisions in `docs/decisions/2026-11-12-observations-and-instructions.md` and the defaults agreed for the questions in it. **Drop 2** (instruction types, the verification chain, disciplines administration) follows.

## What it delivers

| Area | As built |
|---|---|
| Inspections | **No request, no approval.** Anyone on a project except the client opens an inspection's SIM page, and it is open at once. A project can have as many inspections as it needs. Kinds: routine, random, stage, emergency, follow-up, final. **Emergency is just a kind**: it needs no approval and no reason (one may be given). |
| Writing | Everyone except the client writes on an open page: observations for all of them; instructions for those who may write them (consultants, the PM). |
| Closing | **The project manager alone** closes an inspection and **records who was present** (at least one person). The page is then locked. Its records can still be corrected, but never without saying why. |
| Observations | A plain factual note. **No category and no BOQ flag.** A **source label** (the author's discipline, or their role: project manager, clerk of works, contractor, main consultant) is set by the system, so it cannot be forged. Default audience: all parties. |
| Instructions | Default audience: all parties (PLENG internal stays available). Their type, required due date and verification chain come in Drop 2. |
| Defects | **Gone from every screen** and from the SIM. They become instructions (Drop 2). The defect code in the API is dormant, not deleted: see "Known gaps". |
| Main consultant | **One system-wide role**: sees every project, logs observations, opens inspections, recommends, closes projects. Does not issue or verify. The per-project "Main Consultant Engineer" is retired. |
| Clerk of works | The client's eyes and ears on site: belongs to the **client's organisation** and reports to the PM. Logs observations; cannot issue instructions. |
| Client | Read-only. |

## Roles after this drop

| Can... | Client | Main cons. | PM | Consultant | CoW | Contractor |
|---|:-:|:-:|:-:|:-:|:-:|:-:|
| Open an inspection | | yes | yes | yes | yes | yes |
| Log observations | | yes | yes | yes | yes | yes |
| Write and issue instructions | | | yes | yes | | |
| Close an inspection, record who was present | | | yes | | | |
| Close a project | | yes | yes | | | |
| Read everything shared with them | yes | yes | yes | yes | yes | yes |

## Consequences of the new model (please read)

1. **The clerk of works no longer sees contractor reports or requests for time until the PM publishes them**, because they are client-side. This changes Wave 3.
2. **A clerk of works' user account must belong to the client's organisation** to be added to a project (the existing "wrong organisation" safeguard).
3. **An author always sees their own report and its files**, whatever their organisation.
4. **Visits are no longer requested or approved at all**: the old routes are gone.
5. **Old data converts itself**: when the seed runs, inspections that were requested or approved become open, and completed, rejected or cancelled ones become closed. Old kinds of visit stay as they were, and are no longer offered.
6. **Retired role**: nobody can be given the per-project main consultant any more. The seed removes the role if nobody holds it; if someone does, it is kept inert (every permission removed) and not deleted.

## The database change

Small, but **not purely additive**, because two columns are dropped:

| Statement | Count |
|---|---:|
| `DROP CONSTRAINT` (observation category check, emergency-reason check, old status check) | 3 |
| `ADD CONSTRAINT` (the status check, now also allowing open and closed) | 1 |
| `ADD COLUMN` (`observations.source_key`) | 1 |
| `DROP COLUMN` (`observations.category`, `observations.affects_boq`) | 2 |
| `ALTER COLUMN ... SET DEFAULT` (a new inspection starts open) | 1 |
| `CREATE TABLE`, `DROP TABLE`, `RENAME` | 0 |

Existing rows cannot violate the new status check, because it allows more values than before. **The category and the BOQ flag stored on existing observations are discarded** (you decided to drop them). A reference copy of the SQL is in `docs/drop-1-expected-migration.sql`.

> **When you run `pnpm db:generate` you will be asked a question:** *"Is source_key column in observations table created or renamed from another column?"* Choose **`+ source_key create column`** (the first option, just press Enter). It is a new column, not a rename. Choosing "rename" would be wrong.

## Applying it on a development computer

Stop any dev servers first. In `pcpc-backend`:

```bash
git status && git pull
tar -xzf ~/Downloads/pcpc-backend-drop-1.tar.gz
bash drop-1-remove-old-files.sh && rm drop-1-remove-old-files.sh
git --no-pager diff --stat | tail -50      # compare with the expected sizes below
pnpm db:generate                            # answer "create column" when asked
```

Check the new migration file (replace the name):

```bash
f=drizzle/migrations/<the new file>
echo "DROP CONSTRAINT: $(grep -c 'DROP CONSTRAINT' $f)  (expect 3)"
echo "ADD CONSTRAINT:  $(grep -c 'ADD CONSTRAINT' $f)  (expect 1)"
echo "ADD COLUMN:      $(grep -c 'ADD COLUMN' $f)  (expect 1)"
echo "DROP COLUMN:     $(grep -c 'DROP COLUMN' $f)  (expect 2)"
echo "CREATE/DROP TABLE, RENAME: $(grep -ciE 'CREATE TABLE|DROP TABLE|RENAME' $f)  (expect 0)"
```

If the counts match:

```bash
pnpm db:migrate && pnpm db:seed
pnpm verify && git add src tests docs drizzle && git commit -m "feat: inspections opened and closed, plain observations, one main consultant"
```

`pnpm verify` should report **39 test files and 369 tests**. Your local demo data still has the old per-project main consultant and a clerk of works under PLENG; to see the new model locally, reset it: `docker compose down -v && docker compose up -d --wait && pnpm db:migrate && pnpm db:seed && pnpm demo:seed --password '<a local password>'`.

In `pcpc-frontend`:

```bash
git status && git pull
tar -xzf ~/Downloads/pcpc-frontend-drop-1.tar.gz
bash drop-1-remove-old-files.sh && rm drop-1-remove-old-files.sh
pnpm verify && git add app components lib tests types && git commit -m "feat: inspections list and SIM page, plain observations, no defects or visit requests"
```

It should report **35 test files and 300 tests**, then build.

## Putting it on the server (after you push, and only once Drop 2 is also ready, unless you want it now)

```bash
cd ~/app && git pull && cd pcpc-backend/deploy
docker compose exec -T db pg_dump -U pcpc -d pcpc --no-owner | gzip > ~/pcpc-backups/before-drop-1.sql.gz
docker compose build api && ./migrate.sh && ./db-init.sh after && ./seed.sh && docker compose up -d
```

**The seed now deletes things** (retired role, old permissions), so it must run as the migrator: that is what `./seed.sh` does. It also converts old inspections to open or closed.

## Known gaps in this drop

| Gap | Where it is handled |
|---|---|
| The **showcase script and `SHOWCASE.md`** still describe the old flow (visit approval, defects). Do not run `./showcase.sh` until they are updated. | After Drop 2 |
| Instructions still have the old **category** and no required type or due date | Drop 2 |
| The instruction status "On hold" is still called that | Drop 2 (becomes "Paused") |
| **Defect code remains in the API**, mounted and still granted to roles, but no screen uses it | A clean-up wave removes it, with its tests, tables and permissions |
| The disciplines list is not editable by an administrator | Drop 2 |
| "May be a project manager" per discipline | Drop 2 |

## Expected size of each backend change

| File | Added | Removed |
|---|---:|---:|
| `src/database/schema/site-operations.ts` | 4 | 6 |
| `src/database/scripts/seed-demo.ts` | 11 | 6 |
| `src/database/seeds/config/permissions.catalog.ts` | 6 | 5 |
| `src/database/seeds/config/role-permissions.config.ts` | 12 | 20 |
| `src/database/seeds/seed.ts` | 34 | 0 |
| `src/features/attachments/attachments.service.ts` | 3 | 1 |
| `src/features/defects/defects.service.ts` | 1 | 1 |
| `src/features/observations/observations.repository.ts` | 1 | 3 |
| `src/features/observations/observations.routes.ts` | 1 | 1 |
| `src/features/observations/observations.service.ts` | 8 | 9 |
| `src/features/observations/observations.validation.ts` | 4 | 11 |
| `src/features/progress/progress.repository.ts` | 4 | 2 |
| `src/features/projects/index.ts` | 2 | 0 |
| `src/features/projects/projects.repository.ts` | 12 | 0 |
| `src/features/projects/projects.service.ts` | 13 | 0 |
| `src/features/sim/sim.service.ts` | 13 | 29 |
| `src/features/sim/sim.validation.ts` | 9 | 37 |
| `src/features/site-instructions/site-instructions.validation.ts` | 1 | 1 |
| `src/features/site-visits/site-visits.controller.ts` | 5 | 13 |
| `src/features/site-visits/site-visits.routes.ts` | 4 | 16 |
| `src/features/site-visits/site-visits.service.ts` | 43 | 100 |
| `src/features/site-visits/site-visits.validation.ts` | 12 | 27 |
| `src/features/site-visits/site-visits.workflow.ts` | 6 | 11 |
| `src/shared/constants/database.ts` | 11 | 1 |
| `tests/database/attachments-sim-video.db.test.ts` | 1 | 1 |
| `tests/database/boq-and-category.db.test.ts` | 25 | 40 |
| `tests/database/documents.db.test.ts` | 3 | 1 |
| `tests/database/editing.db.test.ts` | 5 | 5 |
| `tests/database/emergency-visits.db.test.ts` | 0 | 109 |
| `tests/database/governance.db.test.ts` | 9 | 6 |
| `tests/database/inspections.db.test.ts` | 117 | 0 |
| `tests/database/instruction-responses.db.test.ts` | 10 | 2 |
| `tests/database/progress.db.test.ts` | 15 | 10 |
| `tests/database/project-setup.db.test.ts` | 5 | 5 |
| `tests/database/sim.db.test.ts` | 185 | 244 |
| `tests/database/site-operations.db.test.ts` | 56 | 41 |
| `tests/setup/fixture.ts` | 6 | 3 |
| `tests/unit/progress-calc.test.ts` | 1 | 1 |
| `tests/unit/role-permissions-config.test.ts` | 21 | 20 |
| `tests/unit/workflows.test.ts` | 5 | 3 |


## Expected size of each frontend change

| File | Added | Removed |
|---|---:|---:|
| `app/(app)/projects/[projectId]/defects/page.tsx` | 0 | 125 |
| `app/(app)/projects/[projectId]/observations/page.tsx` | 3 | 2 |
| `app/(app)/projects/[projectId]/sim/[visitId]/page.tsx` | 19 | 8 |
| `app/(app)/projects/[projectId]/sim/page.tsx` | 43 | 3 |
| `app/(app)/projects/[projectId]/site-visits/page.tsx` | 0 | 52 |
| `components/inspection/DefectsView.tsx` | 0 | 1552 |
| `components/inspection/ObservationsView.tsx` | 15 | 23 |
| `components/inspection/SiteVisitsView.tsx` | 0 | 1012 |
| `components/sim/CloseInspectionDialog.tsx` | 73 | 0 |
| `components/sim/OpenInspectionDialog.tsx` | 92 | 0 |
| `components/sim/SimEntries.tsx` | 6 | 28 |
| `components/sim/SimEntryForm.tsx` | 111 | 116 |
| `components/sim/SimIndexView.tsx` | 44 | 33 |
| `components/sim/SimPageView.tsx` | 27 | 21 |
| `lib/adapters.ts` | 5 | 55 |
| `lib/format.ts` | 49 | 71 |
| `lib/inspection-data.ts` | 2 | 27 |
| `lib/portal.ts` | 3 | 5 |
| `lib/queries.ts` | 20 | 84 |
| `lib/sim.ts` | 26 | 67 |
| `lib/visit-rules.ts` | 0 | 25 |
| `tests/adapters.test.ts` | 2 | 27 |
| `tests/evidence-files.test.ts` | 5 | 4 |
| `tests/governance-ui.test.ts` | 2 | 2 |
| `tests/inspection-dialogs.test.tsx` | 115 | 0 |
| `tests/portal.test.ts` | 14 | 15 |
| `tests/sim-entry-form.test.tsx` | 44 | 51 |
| `tests/sim-index-view.test.tsx` | 65 | 45 |
| `tests/sim-page-view.test.tsx` | 76 | 72 |
| `tests/sim-rules.test.ts` | 54 | 88 |
| `tests/site-visit-emergency-form.test.tsx` | 0 | 92 |
| `tests/visit-rules.test.ts` | 0 | 56 |
| `types/api.ts` | 13 | 68 |
| `types/view.ts` | 7 | 59 |

