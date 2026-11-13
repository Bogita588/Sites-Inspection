# Drop 6: the Site Instruction Book, as the people who use it asked

**Apply Drop 5 first** (and commit it). This drop has **one migration**.

## What changed

| Area | As built |
|---|---|
| **Naming** | One sheet is a **Site Instruction Manual**. The list of every sheet is the **Site Instruction Book** |
| **The sheet's page** | Five parts, top to bottom: **what the sheet is** (company (contractor), project, date, number, reported by, and an optional checklist: site report, site instructions, site incident); **the figures** (observations, instructions, who was present); **the observations**; **the instructions**; **the paper manual** |
| **Adding** | **Add observation** beside the observations and **Add instruction** beside the instructions. There is no combined "Add to this page" form |
| **One dialog each** | The **Log Site Observation** and **Issue Site Instruction** dialogs are the same on the Observations page, the Instructions page and the sheet. From a sheet, **Link to Site Visit** is already chosen and fixed; on the other pages it is left open to choose |
| **Editing** | Each observation and instruction has **Edit**. An edited observation is marked **Edited**, an edited instruction **Edited ×n**. A **draft** instruction is edited directly, with no reason. An issued instruction needs a reason, and can be edited only until the contractor acknowledges it, after which a follow-up is issued |
| **Reported by** | Whoever issued the instructions on the sheet, or whoever opened the inspection when there are none |
| **BOQ and money** | **Removed**: the "affects the BOQ" flag and filter, the BOQ document category, the variation and valuation document categories, and the word "variation" in the type "Design change" |
| **Audience** | **Removed**: nobody chooses who can see an observation or an instruction. Everyone reads everything in the book. Drafts stay private to those who write them |

## Who can do what

| | Consultant | Clerk of Works | Project Manager | Main Consultant | Contractor | Client |
|---|:-:|:-:|:-:|:-:|:-:|:-:|
| Add and edit observations and instructions | yes | yes | read | read | read | read |
| Open an inspection | yes | yes | yes | yes | yes | yes |
| File and correct paper-manual pages | yes | yes | yes | no | no | no |
| Close an inspection | no | no | yes | no | no | no |
| Tick the checklist at the top of a sheet | yes | yes | read | read | read | read |
| Verify finished work | no | on site | closes | no | no | no |

## The database change

| Statement | Count |
|---|---:|
| `DROP CONSTRAINT` (the document category rule, replaced) | 1 |
| `ADD CONSTRAINT` (the document category rule, and the checklist rule) | 2 |
| `DROP COLUMN` (`instructions.affects_boq`, `defects.affects_boq`) | 2 |
| `ADD COLUMN` (`site_visits.report_kinds`) | 1 |

A reference copy is in `docs/drop-6-expected-migration.sql`. The two dropped columns held only the BOQ flag. `./seed.sh` (or `pnpm db:seed`) also converts any older observation or instruction that was narrowed to an audience into "all parties". Nothing else is lost.

## Applying it on a development computer

Close any dev server first, and run the backend and the frontend **one after the other**. In `pcpc-backend`:

```bash
git status && git pull
tar -xzf ~/Downloads/pcpc-backend-drop-6.tar.gz
bash drop-6-remove-old-files.sh && rm drop-6-remove-old-files.sh
git --no-pager diff --stat | tail -25
pnpm db:generate
```

`db:generate` should not ask any question. Check the new migration (use its real name):

```bash
f=$(ls drizzle/migrations/*.sql | sort | tail -1); echo "$f"
echo "DROP CONSTRAINT: $(grep -c 'DROP CONSTRAINT' $f)  (expect 1)"
echo "ADD CONSTRAINT:  $(grep -c 'ADD CONSTRAINT' $f)  (expect 2)"
echo "DROP COLUMN:     $(grep -c 'DROP COLUMN' $f)  (expect 2)"
echo "ADD COLUMN:      $(grep -c 'ADD COLUMN' $f)  (expect 1)"
echo "Anything else:   $(grep -ciE 'CREATE|RENAME|DROP TABLE|ALTER COLUMN' $f)  (expect 0)"
```

If the counts match:

```bash
pnpm db:migrate && pnpm db:seed
pnpm verify && git add src tests docs deploy drizzle scripts && git commit -m "feat: Site Instruction Book: separate add and edit for observations and instructions, consultants and clerk of works write, no audience, no BOQ"
```

`pnpm verify` should report **44 test files and 457 tests**. In `pcpc-frontend`:

```bash
git status && git pull
tar -xzf ~/Downloads/pcpc-frontend-drop-6.tar.gz
bash drop-6-remove-old-files.sh && rm drop-6-remove-old-files.sh
rm -rf .next
pnpm verify && git add app components lib tests types && git commit -m "feat: Site Instruction Book sheet in five parts, shared observation and instruction dialogs, edit and draft edit, no BOQ, no audience"
```

It should report **46 test files and 498 tests**, then build.

## Putting it on the server

Use the same steps as for Drop 5: **backup first**, then `docker compose build`, `./migrate.sh`, `./db-init.sh after`, `./seed.sh` (this converts older records to "all parties"), `docker compose up -d`. This drop creates no table or sequence, so no extra grant is needed.

## Decisions I made

| Decision | Why |
|---|---|
| The **contractor can no longer log an observation**, and neither can the client or the main consultant | "Only consultants and the Clerk of Works add; the rest view" |
| The **project manager no longer writes instructions** and cannot edit them | Same rule. The PM keeps verifying and closing, opening and closing inspections, and filing the paper manual |
| A draft instruction is visible only to PLENG and to the person who wrote it | A draft is not yet an order. The Clerk of Works sees their own drafts, not a consultant's |
| The old "unified entries" server endpoint is left in place but no screen uses it | Removing it is a separate clean-up |

## Known gaps

| Gap | Where |
|---|---|
| Whether the list is called **Site Instruction Book** or **Site Instruction Book** | Say which, and it is a one-word change |
| **Docs**: all files and photos by project | A later increment |
| Notifications, Close Project, offline capture, dashboard figures and reports | Later waves |

## Expected size of each backend change

| File | Added | Removed |
|---|---:|---:|
| `scripts/showcase-setup.mjs` | 9 | 8 |
| `src/database/schema/quality.ts` | 1 | 2 |
| `src/database/schema/site-operations.ts` | 4 | 3 |
| `src/database/seeds/config/role-permissions.config.ts` | 13 | 14 |
| `src/database/seeds/seed.ts` | 5 | 2 |
| `src/features/attachments/attachments.service.ts` | 8 | 5 |
| `src/features/defects/defects.repository.ts` | 1 | 2 |
| `src/features/defects/defects.service.ts` | 2 | 4 |
| `src/features/defects/defects.validation.ts` | 1 | 5 |
| `src/features/observations/observations.service.ts` | 1 | 5 |
| `src/features/observations/observations.validation.ts` | 2 | 5 |
| `src/features/sim/sim.service.ts` | 2 | 0 |
| `src/features/sim/sim.validation.ts` | 1 | 4 |
| `src/features/site-instructions/site-instructions.repository.ts` | 6 | 7 |
| `src/features/site-instructions/site-instructions.service.ts` | 14 | 13 |
| `src/features/site-instructions/site-instructions.validation.ts` | 2 | 8 |
| `src/features/site-visits/index.ts` | 1 | 1 |
| `src/features/site-visits/site-visits.controller.ts` | 5 | 1 |
| `src/features/site-visits/site-visits.repository.ts` | 10 | 0 |
| `src/features/site-visits/site-visits.routes.ts` | 3 | 1 |
| `src/features/site-visits/site-visits.service.ts` | 41 | 5 |
| `src/features/site-visits/site-visits.validation.ts` | 7 | 1 |
| `src/shared/constants/database.ts` | 4 | 16 |
| `src/shared/utils/query-flags.ts` | 0 | 4 |
| `tests/database/boq-and-category.db.test.ts` | 0 | 83 |
| `tests/database/clerk-manager-and-instruction-basics.db.test.ts` | 28 | 12 |
| `tests/database/defects-and-evidence.db.test.ts` | 5 | 3 |
| `tests/database/editing.db.test.ts` | 25 | 22 |
| `tests/database/governance.db.test.ts` | 12 | 10 |
| `tests/database/home-overview.db.test.ts` | 4 | 4 |
| `tests/database/instruction-responses.db.test.ts` | 5 | 5 |
| `tests/database/instruction-types-and-verification.db.test.ts` | 4 | 3 |
| `tests/database/plain-records.db.test.ts` | 86 | 0 |
| `tests/database/sim-paper-pages.db.test.ts` | 3 | 3 |
| `tests/database/sim.db.test.ts` | 71 | 41 |
| `tests/database/site-operations.db.test.ts` | 13 | 17 |
| `tests/database/site-visit-checklist.db.test.ts` | 76 | 0 |
| `tests/unit/role-permissions-config.test.ts` | 23 | 6 |


## Expected size of each frontend change

| File | Added | Removed |
|---|---:|---:|
| `app/(app)/projects/[projectId]/observations/page.tsx` | 4 | 24 |
| `app/(app)/projects/[projectId]/sim/[visitId]/page.tsx` | 57 | 39 |
| `app/(app)/projects/[projectId]/sim/page.tsx` | 2 | 2 |
| `components/inspection/EditInstructionDialog.tsx` | 12 | 14 |
| `components/inspection/InstructionsScreen.tsx` | 5 | 28 |
| `components/inspection/InstructionsView.tsx` | 39 | 280 |
| `components/inspection/NewInstructionDialog.tsx` | 204 | 0 |
| `components/inspection/NewObservationDialog.tsx` | 164 | 0 |
| `components/inspection/ObservationsView.tsx` | 45 | 217 |
| `components/shell/SectionTabs.tsx` | 1 | 1 |
| `components/sim/OpenInspectionDialog.tsx` | 17 | 2 |
| `components/sim/SimEntries.tsx` | 47 | 17 |
| `components/sim/SimEntryForm.tsx` | 0 | 305 |
| `components/sim/SimIndexView.tsx` | 3 | 3 |
| `components/sim/SimPageView.tsx` | 133 | 136 |
| `lib/adapters.ts` | 1 | 1 |
| `lib/format.ts` | 0 | 3 |
| `lib/instruction-types.ts` | 10 | 12 |
| `lib/portal.ts` | 2 | 2 |
| `lib/queries.ts` | 38 | 10 |
| `lib/record.ts` | 92 | 0 |
| `lib/sim.ts` | 0 | 223 |
| `tests/adapters.test.ts` | 1 | 1 |
| `tests/app-shell.test.tsx` | 6 | 6 |
| `tests/inspection-dialogs.test.tsx` | 30 | 0 |
| `tests/instruction-verification.test.tsx` | 29 | 26 |
| `tests/new-record-dialogs.test.tsx` | 282 | 0 |
| `tests/section-tabs.test.tsx` | 3 | 3 |
| `tests/sim-entry-form.test.tsx` | 0 | 281 |
| `tests/sim-page-view.test.tsx` | 184 | 120 |
| `tests/sim-rules.test.ts` | 0 | 221 |
| `types/api.ts` | 9 | 4 |
| `types/view.ts` | 3 | 1 |

