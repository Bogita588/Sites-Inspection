# Drop 2: instruction types, verification, disciplines

Builds on Drop 1 and on `docs/decisions/2026-11-12-observations-and-instructions.md`.

## What it delivers

| Area | As built |
|---|---|
| Instruction type | One of nine is **required** when an instruction is written: defect rectification, design clarification / RFI response, design change / variation, HSE compliance, quality control and material testing, work sequence and coordination, suspension / hold work, site logistics and access, statutory and authority compliance. It replaces the old category. |
| What a type suggests | The type pre-fills the priority and the BOQ flag, which the author can change: HSE, suspension and statutory start **High**; site logistics **Low**; the rest **Medium**. A **design change** starts flagged for the BOQ. The server applies the same suggestions when a request leaves them out. |
| Deadline | **Required**. It can be moved, never removed. |
| Fixed once issued | A draft is edited directly. An issued instruction's type changes only by an **amendment with a reason**. |
| Paused | "On hold" is now **"Paused"**, so it is not confused with the type "Suspension / hold work". The seed converts old rows. |
| Verification | The contractor submits finished work. The **Clerk of Works verifies on site**: they must say what they checked and have **attached their own evidence** first. The **project manager then verifies and closes** it. Nobody else verifies. |
| Sending work back | Either verifier may send it back to the contractor, **with a reason**. |
| PM closing directly | If the project has a Clerk of Works, the PM must say why they are closing without them. With no Clerk of Works, no reason is needed. |
| History | The contractor, client and Clerk of Works read the history from the moment of issue. PLENG's drafting before that stays PLENG's. |
| Disciplines | The administrator adds, renames, gives a short code, says whether a discipline **may lead a project**, and stops offering it (never deletes). Seeded as decided: Architecture (ARCH), Engineer, civil and structural (ENG), Services, plumbing and electrical (SERV), Quantity surveying (QS). The three older ones are retired. |
| Showcase | `scripts/showcase-setup.mjs` and `deploy/SHOWCASE.md` match the new model: five accounts, a closed and an open inspection, and one instruction taken all the way through verification. |

## A fix to something already committed in Drop 1

**The Instructions and Observations screens hid records from the client and from the Clerk of Works unless they were shared with the client specifically.** Since the default audience is now "all parties", they would have seen empty lists there (the SIM page was unaffected). Both screens now show what the server sends, and the server alone decides who sees what. Two regression tests cover it. A link on the Instructions page that still pointed to the deleted Site visits page was also fixed.

## Who verifies

| Step | Who | Needs |
|---|---|---|
| Submit finished work | Contractor | |
| Verify on site | Clerk of Works | what they checked, and their own attached evidence |
| Verify and close | Project manager | nothing, or a reason when going around the Clerk of Works |
| Send back | Clerk of Works or project manager | a reason |
| Reopen | Project manager | a reason |

Consultants no longer verify (they advise outside the platform). The main consultant, the client, the contractor and ICT do not verify.

## The database change

Not purely additive: `instructions.category` is dropped.

| Statement | Count |
|---|---:|
| `DROP CONSTRAINT` (the category check and the status check) | 2 |
| `ADD CONSTRAINT` (the type check, and the status check now allowing the new statuses) | 2 |
| `ADD COLUMN` (`instructions.instruction_type`, `disciplines.short_code`, `disciplines.may_be_pm`) | 3 |
| `DROP COLUMN` (`instructions.category`) | 1 |
| `CREATE TABLE`, `DROP TABLE`, `RENAME` | 0 |

Existing instructions keep an **empty type** (shown as "No type"); the check allows that. **Their stored categories are discarded.** A reference copy of the SQL is in `docs/drop-2-expected-migration.sql`.

> If `pnpm db:generate` asks whether `instruction_type` is "created or renamed from another column", choose **create column** (the first option, just press Enter).

## Applying it on a development computer

Close any dev server first. **Delete `.next` in the frontend before `pnpm verify`** (a stale build cache fails the type check). In `pcpc-backend`:

```bash
git status && git pull
tar -xzf ~/Downloads/pcpc-backend-drop-2.tar.gz
git --no-pager diff --stat | tail -50
pnpm db:generate
```

Check the new migration file (use its real name):

```bash
f=drizzle/migrations/<the new file>
echo "DROP CONSTRAINT: $(grep -c 'DROP CONSTRAINT' $f)  (expect 2)"
echo "ADD CONSTRAINT:  $(grep -c 'ADD CONSTRAINT' $f)  (expect 2)"
echo "ADD COLUMN:      $(grep -c 'ADD COLUMN' $f)  (expect 3)"
echo "DROP COLUMN:     $(grep -c 'DROP COLUMN' $f)  (expect 1)"
echo "CREATE/DROP TABLE, RENAME: $(grep -ciE 'CREATE TABLE|DROP TABLE|RENAME' $f)  (expect 0)"
```

If the counts match:

```bash
pnpm db:migrate && pnpm db:seed
pnpm verify && git add src tests docs drizzle scripts deploy && git commit -m "feat: instruction types, two-step verification, paused status, disciplines admin"
```

`pnpm verify` should report **40 test files and 396 tests**. In `pcpc-frontend`:

```bash
git status && git pull
tar -xzf ~/Downloads/pcpc-frontend-drop-2.tar.gz
rm -rf .next
pnpm verify && git add app components lib tests types && git commit -m "feat: instruction types and deadlines, verification panels, disciplines admin, shared records visible to the client side"
```

It should report **38 test files and 331 tests**, then build, with `/administration/disciplines` in the route list.

## Putting Drops 1 and 2 on the server (once, together)

Nothing from Drop 1 is on the server yet. Back up first, then:

```bash
cd ~/app && git pull && cd pcpc-backend/deploy
docker compose exec -T db pg_dump -U pcpc -d pcpc --no-owner | gzip > ~/pcpc-backups/before-drops-1-2.sql.gz
docker compose build api && ./migrate.sh && ./db-init.sh after && ./seed.sh && docker compose up -d
```

`./seed.sh` must be used: the seed now deletes retired roles and permissions, converts old inspections and "on hold" instructions, and retires three disciplines. **A main consultant can only be created on the server**: `./create-admin.sh main_consultant`. Do not deploy within 24 hours of the showcase, and redo the dry run afterwards.

## Decisions made while building, for you to confirm

| Decision | Why |
|---|---|
| No in-app consultant "recommendations" | The product owner said the PM consults them outside the platform |
| The Clerk of Works' evidence must be **their own** attachment | The contractor's photos are the claim, not the check |
| A PM may close without the Clerk of Works, but must say why | A Clerk of Works may be away; the reason stays on record |
| A type may be empty on old instructions | So they keep working |
| "May be PM" is enforced only when someone is **added as PM** | It is the only place a project manager is chosen |
| Discipline short codes are upper-cased, and a discipline cannot be deleted | Old records point at them |
| The seed renames the two older disciplines only if nobody had renamed them | An administrator's changes are never overwritten |

## Known gaps

| Gap | Where |
|---|---|
| There is **no Pause or Resume button** (the status exists) | A later increment |
| The **main consultant cannot be recorded as present** at an inspection (not a project member) | To decide |
| The main consultant can only be created on the server | An admin screen later |
| The **client's history view** of shared records, and **discipline routing and filters**, are not built | Later |
| Defect code is still in the API, dormant | A clean-up wave |
| Notifications, Close Project, offline capture, dashboard and reports | Later waves |

## Expected size of each backend change

| File | Added | Removed |
|---|---:|---:|
| `scripts/showcase-setup.mjs` | 63 | 48 |
| `src/database/schema/disciplines.ts` | 16 | 2 |
| `src/database/schema/site-operations.ts` | 4 | 3 |
| `src/database/seeds/config/permissions.catalog.ts` | 3 | 1 |
| `src/database/seeds/config/role-permissions.config.ts` | 3 | 3 |
| `src/database/seeds/seed.ts` | 24 | 12 |
| `src/features/attachments/attachments.repository.ts` | 9 | 0 |
| `src/features/attachments/attachments.service.ts` | 2 | 0 |
| `src/features/attachments/index.ts` | 1 | 1 |
| `src/features/disciplines/disciplines.controller.ts` | 19 | 3 |
| `src/features/disciplines/disciplines.repository.ts` | 31 | 5 |
| `src/features/disciplines/disciplines.routes.ts` | 8 | 1 |
| `src/features/disciplines/disciplines.service.ts` | 53 | 4 |
| `src/features/disciplines/disciplines.validation.ts` | 28 | 0 |
| `src/features/projects/index.ts` | 1 | 1 |
| `src/features/projects/projects.repository.ts` | 12 | 1 |
| `src/features/projects/projects.service.ts` | 6 | 0 |
| `src/features/sim/sim.validation.ts` | 7 | 4 |
| `src/features/site-instructions/site-instructions.repository.ts` | 2 | 2 |
| `src/features/site-instructions/site-instructions.service.ts` | 57 | 19 |
| `src/features/site-instructions/site-instructions.validation.ts` | 17 | 11 |
| `src/features/site-instructions/site-instructions.workflow.ts` | 13 | 6 |
| `src/shared/constants/database.ts` | 34 | 1 |
| `tests/database/attachments-sim-video.db.test.ts` | 1 | 1 |
| `tests/database/boq-and-category.db.test.ts` | 29 | 17 |
| `tests/database/defects-and-evidence.db.test.ts` | 2 | 2 |
| `tests/database/disciplines.db.test.ts` | 133 | 7 |
| `tests/database/editing.db.test.ts` | 3 | 3 |
| `tests/database/governance.db.test.ts` | 2 | 2 |
| `tests/database/instruction-responses.db.test.ts` | 2 | 2 |
| `tests/database/instruction-types-and-verification.db.test.ts` | 231 | 0 |
| `tests/database/meetings.db.test.ts` | 1 | 1 |
| `tests/database/sim.db.test.ts` | 2 | 2 |
| `tests/database/site-operations.db.test.ts` | 19 | 10 |


## Expected size of each frontend change

| File | Added | Removed |
|---|---:|---:|
| `app/(app)/administration/disciplines/page.tsx` | 107 | 0 |
| `app/(app)/administration/page.tsx` | 1 | 0 |
| `app/(app)/projects/[projectId]/instructions/page.tsx` | 4 | 2 |
| `components/admin/DisciplineDialog.tsx` | 64 | 0 |
| `components/inspection/InstructionEvidence.tsx` | 56 | 0 |
| `components/inspection/InstructionsView.tsx` | 120 | 31 |
| `components/inspection/ObservationsView.tsx` | 1 | 2 |
| `components/sim/SimEntries.tsx` | 4 | 4 |
| `components/sim/SimEntryForm.tsx` | 20 | 10 |
| `lib/adapters.ts` | 1 | 1 |
| `lib/format.ts` | 6 | 12 |
| `lib/instruction-types.ts` | 34 | 0 |
| `lib/queries.ts` | 25 | 1 |
| `lib/sim.ts` | 16 | 8 |
| `tests/discipline-dialog.test.tsx` | 78 | 0 |
| `tests/instruction-verification.test.tsx` | 206 | 0 |
| `tests/shared-records-visible.test.tsx` | 65 | 0 |
| `tests/sim-entry-form.test.tsx` | 41 | 3 |
| `tests/sim-page-view.test.tsx` | 2 | 2 |
| `tests/sim-rules.test.ts` | 27 | 11 |
| `types/api.ts` | 18 | 5 |
| `types/view.ts` | 2 | 1 |

