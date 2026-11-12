# Wave 3: field reports, progress and extensions of time

Built on the defaults you confirmed (D1 to D7). Waves A and B must be applied first. Everything here is provisional PLENG policy: the report workflow is one configuration file (`progress.workflow.ts`), so it can change without touching service code.

## What it delivers

| Decision | As built |
|---|---|
| D1 | The clerk of works and the contractor's representative write field reports. Nobody else can. |
| D2 | A report holds a period, a narrative, an overall percentage, optional work items (name and percentage), delays and constraints, and photos, videos or PDFs. |
| D3 | A report is a **draft**, then **submitted**. Consultants may **recommend** (agree, or query with a comment): advice that moves nothing. The project manager then **signs it off** or **returns** it with a reason. A returned report goes back to its author, who corrects it and sends it again. A signed-off report is locked: corrections go in a new report. |
| D4 | The author's percentage is kept as **reported**. At sign-off the project manager may set their own, which is kept as **verified**. A different verified figure needs a reason. Neither ever overwrites the other. |
| D5 | PLENG always sees sent reports. A draft or a returned report is its author's own working copy. A contractor's report is for the contractor and PLENG until signed off; anyone else's is for PLENG. Signing off **publishes to all parties by default** (the project manager may choose not to), and that is the first time the client can see it. Consultants' recommendations are for PLENG only. |
| D6 | The contractor requests days with a reason and evidence. The project manager grants or declines, and may grant a **different number of days** (with a reason). The project's original end date is never overwritten: granted days are added on top and shown as an extended date. The contractor may withdraw a request while it waits. |
| D7 | The project page shows **planned** progress (from the original dates), the latest **reported** figure, and the latest **verified** figure. Each viewer counts only the reports they may see, so the client's figures move only when a report is signed off and published. |

Also: a sent report is closed to edits and new files; only the author can add files to a report, and only the requester to a request; whoever decides does not also "recommend"; every step is in the audit history with who, when and why.

## Permissions

| Role | Reports | Time |
|---|---|---|
| Clerk of works | write; recommend on others' reports | read |
| Contractor | write | **request**, withdraw |
| Consultants, main consultant | recommend | read |
| Project manager | **sign off, return**; read all | **decide**; read |
| Client | read signed-off reports and the figures | none (sees only the extended finish date) |

A new permission group `extension` (`view`, `request`, `decide`) was added. Nothing was removed from any role, so the seed only adds, and runs fine as the restricted database login.

## API

| Endpoint | Purpose |
|---|---|
| `GET /projects/:id/progress/summary` | The three figures, the original and extended finish, and (for those who may see requests) how many wait |
| `GET`, `POST /projects/:id/progress/reports` | List what this person may see; write a draft |
| `GET`, `PATCH /projects/:id/progress/reports/:rid` | One report with what its viewer may do next (`actions`) and PLENG's recommendations; edit a draft or returned report |
| `POST .../reports/:rid/submit`, `/recommendations`, `/sign-off`, `/return` | The workflow |
| `GET`, `POST /projects/:id/extensions` | List; request time |
| `POST .../extensions/:eid/withdraw`, `/decision` | Withdraw; grant or decline |
| `POST /projects/:id/attachments` | `entityType` may now be `progress_report` or `extension_request` |

Every change takes `expectedVersion`; a stale one is refused with 409.

## The database change

Three new tables (`progress_reports`, `progress_recommendations`, `extension_requests`) and **two existing checks widened**: `attachments_entity_type_check` and `rc_type` (the reference-number types), which now also allow the new record types. Existing rows cannot violate a check that only allows more. A reference copy is in `docs/wave-3-expected-migration.sql`.

## Applying it on a development computer (in `pcpc-backend`)

```bash
git pull
tar -xzf ~/Downloads/pcpc-backend-wave-3.tar.gz
git --no-pager diff --stat | tail -30       # compare with the expected sizes below
pnpm db:generate
```

Check the new migration file (replace the name):

```bash
f=drizzle/migrations/<the new file>
echo "CREATE TABLE: $(grep -c 'CREATE TABLE' $f)  (expect 3)"
echo "DROP CONSTRAINT: $(grep -c 'DROP CONSTRAINT' $f)  (expect 2)"
echo "ADD CONSTRAINT: $(grep -c 'ADD CONSTRAINT' $f)  (expect 11)"
echo "CREATE INDEX: $(grep -cE 'CREATE (UNIQUE )?INDEX' $f)  (expect 5)"
echo "DROP TABLE / DROP COLUMN / RENAME / ADD COLUMN: $(grep -ciE 'DROP TABLE|DROP COLUMN|RENAME|ADD COLUMN' $f)  (expect 0)"
```

Then:

```bash
pnpm db:migrate && pnpm db:seed
pnpm verify && git add src tests docs drizzle && git commit -m "feat: field reports, progress and extensions of time"
```

`pnpm verify` should report **39 test files and 374 tests**. Close any dev servers first.

In `pcpc-frontend`:

```bash
tar -xzf ~/Downloads/pcpc-frontend-wave-3.tar.gz
pnpm verify && git add app components lib tests types && git commit -m "feat: progress screens"
```

It should report **36 test files and 297 tests**, then build.

## Putting it on the server (after you push)

```bash
cd ~/app && git pull && cd pcpc-backend/deploy
./backup.sh   # or the dump command from the last deployment
docker compose build api && ./migrate.sh && ./db-init.sh after && ./seed.sh && docker compose up -d
```

`./db-init.sh after` is what gives the restricted API login access to the three new tables, so do not skip it.

## Expected size of each backend change

| File | Added | Removed |
|---|---:|---:|
| `src/database/schema/index.ts` | 1 | 0 |
| `src/database/schema/progress.ts` | 123 | 0 |
| `src/database/seeds/config/permissions.catalog.ts` | 2 | 0 |
| `src/database/seeds/config/role-permissions.config.ts` | 5 | 5 |
| `src/features/attachments/attachments.repository.ts` | 44 | 1 |
| `src/features/attachments/attachments.service.ts` | 6 | 2 |
| `src/features/progress/index.ts` | 1 | 0 |
| `src/features/progress/progress.calc.ts` | 22 | 0 |
| `src/features/progress/progress.controller.ts` | 73 | 0 |
| `src/features/progress/progress.repository.ts` | 158 | 0 |
| `src/features/progress/progress.routes.ts` | 50 | 0 |
| `src/features/progress/progress.service.ts` | 418 | 0 |
| `src/features/progress/progress.validation.ts` | 88 | 0 |
| `src/features/progress/progress.workflow.ts` | 22 | 0 |
| `src/routes/v1.routes.ts` | 2 | 0 |
| `src/shared/constants/database.ts` | 16 | 2 |
| `tests/database/progress.db.test.ts` | 605 | 0 |
| `tests/setup/db.ts` | 3 | 0 |
| `tests/unit/progress-calc.test.ts` | 86 | 0 |


## Expected size of each frontend change

| File | Added | Removed |
|---|---:|---:|
| `app/(app)/projects/[projectId]/page.tsx` | 10 | 2 |
| `app/(app)/projects/[projectId]/progress/[reportId]/page.tsx` | 62 | 0 |
| `app/(app)/projects/[projectId]/progress/page.tsx` | 120 | 0 |
| `components/progress/ProgressDialogs.tsx` | 217 | 0 |
| `components/progress/ProgressSummaryCard.tsx` | 51 | 0 |
| `components/progress/ProgressView.tsx` | 121 | 0 |
| `components/progress/ReportDetailView.tsx` | 141 | 0 |
| `components/progress/ReportFormDialog.tsx` | 103 | 0 |
| `lib/format.ts` | 42 | 0 |
| `lib/portal.ts` | 1 | 0 |
| `lib/progress.ts` | 187 | 0 |
| `lib/queries.ts` | 88 | 0 |
| `lib/use-report-saver.ts` | 49 | 0 |
| `tests/portal.test.ts` | 7 | 0 |
| `tests/progress-dialogs.test.tsx` | 168 | 0 |
| `tests/progress-rules.test.ts` | 213 | 0 |
| `tests/progress-summary-card.test.tsx` | 58 | 0 |
| `tests/progress-view.test.tsx` | 134 | 0 |
| `tests/report-detail-view.test.tsx` | 141 | 0 |
| `tests/report-form-dialog.test.tsx` | 124 | 0 |
| `types/api.ts` | 96 | 1 |


## Not in this wave

| Item | Where |
|---|---|
| Telling people when a report arrives or is decided | Notifications wave |
| Writing a report offline | Offline wave |
| Closing a project | Wave 5 |
| Progress measured against the BOQ; granted time moving the programme automatically | Not built: the figures are the submitter's and the project manager's own |
| Client visibility of extension requests | Deliberately none: the client sees only the extended finish date |
