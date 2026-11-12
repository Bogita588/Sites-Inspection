# Stage A: the Site Instruction Manual (SIM)

Built on the confirmed defaults D1 to D8. Everything is provisional PLENG policy, kept in configuration so it can change without touching service code.

## What it delivers

A project's SIM is the list of its visits' pages. **A SIM page is the visit itself**: no new table. A page is written on while the visit is open and locks when the visit is completed.

| Decision | As built |
|---|---|
| D1 | The PM **opens** every visit, ordinary or emergency. The main consultant can too. This replaces the wave 1 rule that only the main consultant approved ordinary visits. A visit the PM approved is shown as **Open**. |
| D2 | While a page is open, only the people the PM chose for that visit, and the PM, may write on it. Everyone else reads. When the visit is completed the page **locks**: records can still be corrected, but a change to a record from a completed visit needs a **reason**. |
| D3 | A fourth audience, **All parties** (PLENG, contractor and client). It is the default for observations and defects written on a SIM page. Instructions default to the contractor. Internal stays for confidential notes. A record can now reach both the client and the contractor. |
| D8 | An instruction can be issued straight away with an "Issue to the contractor now" switch, **off** by default, so a draft can be reviewed first. Only people who may issue instructions see the switch. |
| One form | One request saves observations, defects and instructions **together, or nothing**. Items can point at each other (a defect raised from an observation, an instruction answering defects) and the links are made in the same step. |
| Files | Each entry carries its own photos, videos and PDFs, shown under it. The visit itself can carry files too, including a photo of the paper SIM page with its page number. |

## Permissions that changed

| Role | Change |
|---|---|
| Project manager | `site_visit:approve` (opens every visit) and `sim_page:manage` (may write on any open page, not only as a chosen attendee) |
| Client | `sim_page:view` (every party can read the SIM) |
| Main consultant (system role) | unchanged. Opens visits, sees every page, cannot write unless chosen |

Nothing was removed from any role, so the seed only adds permissions and runs fine as the restricted database login.

## API

| Endpoint | Purpose |
|---|---|
| `GET /projects/:id/sim` | The index: every visit as a page, with counts of what this viewer may see, and whether they may write on it now |
| `GET /projects/:id/sim/:visitId` | One page: the visit, `canWrite` and `lockedReason`, the entries this viewer may see, each entry's files (`attachments`, by entry id) and the visit's own `files` |
| `POST /projects/:id/sim/:visitId/entries` | Save observations, defects and instructions together. Items may carry a `ref` and point at each other with `observationRef` and `defectRefs`. Returns what was created, each with its `ref`, so files can be attached to the right record |
| `POST /projects/:id/attachments` | `entityType` may now be `site_visit` (writers only, while the page is open) |
| `GET` defects and instructions | New filter `siteVisitId` |
| Observation and defect edits | Need a `reason` when the record belongs to a completed visit |

Audiences: `internal` (PLENG only), `contractor` (PLENG and the contractor), `client` (PLENG and the client, **not** the contractor), `all_parties` (everyone). A file follows its record's audience.

## The database change

The migration drops and recreates **six** check constraints: `attachments_entity_type_check` and the visibility check on documents, instructions, observations, defects and meetings. Each new check allows more values than the old one, so no existing row can violate it. Nothing else changes. A reference copy is in `docs/stage-a-expected-migration.sql`.

## Applying it on a development computer (in `pcpc-backend`)

```bash
git pull
tar -xzf ~/Downloads/pcpc-backend-stage-a.tar.gz
git --no-pager diff --stat | tail -40       # compare with the expected sizes below
pnpm db:generate
```

Check the new migration file (replace the name):

```bash
f=drizzle/migrations/<the new file>
echo "DROP CONSTRAINT: $(grep -c 'DROP CONSTRAINT' $f)  (expect 6)"
echo "ADD CONSTRAINT:  $(grep -c 'ADD CONSTRAINT' $f)  (expect 6)"
echo "CREATE TABLE / ADD COLUMN: $(grep -ciE 'CREATE TABLE|ADD COLUMN' $f)  (expect 0)"
echo "DROP TABLE / DROP COLUMN / RENAME: $(grep -ciE 'DROP TABLE|DROP COLUMN|RENAME' $f)  (expect 0)"
```

Then:

```bash
pnpm db:migrate && pnpm db:seed
pnpm verify && git add src tests docs drizzle deploy && git commit -m "feat: SIM page per visit, all parties audience, PM opens visits"
```

`pnpm verify` should report **36 test files and 282 tests**. The new `drizzle` migration and its history must be committed.

On the server, after you have pushed and pulled, the steps are the same as for wave 1 (`./backup.sh`, `docker compose build api`, `./migrate.sh && ./db-init.sh after`, the seed, `docker compose up -d`). This one is a **widening** migration, so a database with existing records applies it untouched.

## Expected size of each change

| File | Added | Removed |
|---|---:|---:|
| `src/database/seeds/config/permissions.catalog.ts` | 2 | 1 |
| `src/database/seeds/config/role-permissions.config.ts` | 4 | 3 |
| `src/features/attachments/attachments.repository.ts` | 26 | 2 |
| `src/features/attachments/attachments.service.ts` | 14 | 0 |
| `src/features/attachments/attachments.validation.ts` | 2 | 2 |
| `src/features/attachments/index.ts` | 2 | 0 |
| `src/features/authorization/authorization.policy.ts` | 5 | 5 |
| `src/features/defects/defects.repository.ts` | 20 | 2 |
| `src/features/defects/defects.service.ts` | 33 | 8 |
| `src/features/defects/defects.validation.ts` | 1 | 0 |
| `src/features/defects/index.ts` | 2 | 0 |
| `src/features/observations/index.ts` | 2 | 0 |
| `src/features/observations/observations.repository.ts` | 18 | 1 |
| `src/features/observations/observations.service.ts` | 15 | 6 |
| `src/features/site-instructions/index.ts` | 2 | 0 |
| `src/features/site-instructions/site-instructions.repository.ts` | 28 | 2 |
| `src/features/site-instructions/site-instructions.service.ts` | 37 | 12 |
| `src/features/site-instructions/site-instructions.validation.ts` | 1 | 0 |
| `src/features/site-visits/index.ts` | 3 | 0 |
| `src/features/site-visits/site-visits.service.ts` | 42 | 0 |
| `src/routes/v1.routes.ts` | 2 | 0 |
| `src/shared/constants/database.ts` | 4 | 2 |
| `tests/database/emergency-visits.db.test.ts` | 17 | 8 |
| `tests/unit/role-permissions-config.test.ts` | 13 | 0 |
| `tests/unit/visibility-policy.test.ts` | 13 | 5 |

New files: `src/features/sim/` (five files), `tests/database/sim.db.test.ts`, and the two documents in `docs/`.

## Not in Stage A

| Item | Where |
|---|---|
| Consultants starting projects, PM-only editing of parties and project data, creating organisations, the Team screen rework (D4 to D7) | Stage B |
| Writing a SIM page offline | Offline wave. The entry form needs a connection |
| Notifying the contractor when an instruction is issued or amended | Notifications wave |
| The `superseded` instruction status | Still missing from the workflow |
