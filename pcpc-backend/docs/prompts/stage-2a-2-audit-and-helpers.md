# Stage 2A-2: Audit immutability, transaction helper, core helpers, minimal DB test harness

Stage 2A-1 is complete (13 tables, initial migration 0000, `pnpm verify` green). This stage adds the audit trigger, the transaction helper, three cross-cutting features, and the minimum real-PostgreSQL test harness needed to PROVE them.
Follow CLAUDE.md and the engineering rules. Start in plan mode. Do not write code until I approve the plan.

## Hard rules for this stage
- Any SQL migration or trigger: show me the full SQL and STOP. Do not apply, run or commit it until I approve.
- Do not edit `0000_initial.sql` or its snapshot. Add new migrations only.
- Out of scope: seeds, role/permission config, entity factories, ADRs 0007-0010, `docs/data-model.md`, README rewrite, HTTP routes, authentication, `can()`. Those are Stage 2A-3 or later.
- No new dependencies.

## 1. Audit immutability (custom migration)
Generate with `drizzle-kit generate --custom --name audit_immutability`.
- A function that always raises an exception with a clear message (`audit_logs is append-only`).
- A `BEFORE UPDATE OR DELETE ... FOR EACH ROW` trigger on `audit_logs`.
- A `BEFORE TRUNCATE ... FOR EACH STATEMENT` trigger on `audit_logs`.
- Must apply to every role, including the table owner.

Also create `drizzle/sql/production-hardening.sql` (NOT in the migrations folder, never auto-applied), heavily commented:
- Create `pcpc_migrator` (owns schema, runs migrations) and `pcpc_app` (runtime login).
- `GRANT` only the needed privileges to `pcpc_app`; `REVOKE UPDATE, DELETE, TRUNCATE ON audit_logs FROM pcpc_app`.
- Placeholders for passwords; no real secrets.
Do not write the ADR yet (2A-3).

## 2. Transaction helper: `src/database/transaction.ts`
- Export type `DbExecutor` (accepts the root Drizzle instance or a transaction) and `Tx`.
- Export `withTransaction<T>(fn: (tx: Tx) => Promise<T>): Promise<T>`; rolls back on any thrown error and rethrows it.
- Repositories added in this stage accept `tx?: DbExecutor`, defaulting to the root instance.

## 3. Features (each with index.ts as the only public surface)

### `src/features/audit-logs/`
- Repository: insert one entry; paginated read (filter by project_id, entity_type + entity_id, actor, date range; newest first; cursor or limit/offset).
- Service: `recordAudit(tx, entry)`. `tx` is a REQUIRED parameter (a call without it must fail to compile). Entry fields: actorUserId (nullable), action, entityType, entityId, projectId (nullable), previousValue, newValue, reason, requestId, metadata.
- Service read function for later use. No routes.

### `src/features/reference-counters/`
- `nextReference(tx, projectId, recordType)`: single statement `INSERT ... ON CONFLICT (project_id, record_type) DO UPDATE SET last_number = reference_counters.last_number + 1 RETURNING last_number`. Never MAX()+1. `tx` required.
- Prefix map from constants: `site_visit` -> `SV`, `instruction` -> `INS`, `defect` -> `DEF`, `observation` -> `OBS`. Zero-pad to 4 digits (`SV-0012`); numbers above 9999 keep growing (`SV-10000`), never truncate.
- Use the existing `RECORD_TYPES` constant; do not duplicate the list.

### `src/features/idempotency/`
- Service: `begin(userId, key, requestHash)` returns `{ status: 'new' }`, `{ status: 'replay', responseStatus, responseBody }`, or `{ status: 'in_progress' }`. Same key + different hash throws `ConflictError`.
- `complete(userId, key, responseStatus, responseBody)` stores the response. `find(userId, key)` reads it.
- Default expiry 24h, configurable constant. Safe under concurrent `begin` for the same key (rely on the unique constraint with ON CONFLICT, no read-then-insert race).
- Do not wire into any route.

## 4. Minimal real-PostgreSQL test harness
- Refactor `src/database/migrate.ts` to export `runMigrations(databaseUrl)` and keep its CLI behaviour.
- Vitest projects: `unit` (existing tests, no Docker) and `database` (`**/*.db.test.ts`). `pnpm test` runs both; also add `test:unit` and `test:db`.
- Global setup for the `database` project: start a Postgres container with Testcontainers (same major version as docker-compose), run all migrations via `runMigrations`, expose the URL to tests, stop the container afterwards. Remove the hard-coded `pcpc_test` URL from `vitest.config.ts`.
- `tests/setup/db.ts` with `resetDatabase()`: truncate all non-lookup tables. For `audit_logs` use a clearly commented test-only path: temporarily `ALTER TABLE audit_logs DISABLE TRIGGER USER`, truncate, re-enable, all in one connection/transaction. Never export this helper from `src/`.
- Minimal inserts needed by tests (an organisation, user, project) can be done with small inline helpers in the test files; full factories come in 2A-3.
- If Docker is not running, the `database` project must fail with a clear message, not hang.

## 5. Required tests (all `*.db.test.ts`, real PostgreSQL)
Write each test so it FAILS if the behaviour is broken (verify by temporarily breaking it once where practical).
1. Migrations apply cleanly to an empty database.
2. audit_logs: INSERT works; UPDATE, DELETE and TRUNCATE each throw the append-only error.
3. `recordAudit` inside `withTransaction`: entry is rolled back together with another write when the transaction throws; entry persists when it commits.
4. Type-level: calling `recordAudit` without `tx` is a compile error (`// @ts-expect-error` test, run by `pnpm typecheck`).
5. `withTransaction`: a thrown error rolls back writes made through two different repositories sharing the same `tx`; the original error is rethrown.
6. `nextReference`: 50 concurrent calls (`Promise.all`) for one project and type return 50 unique, gap-free numbers 1..50 inside their own transactions; different projects and different types count independently; formatted `SV-0001` style; 10000th number formats as `SV-10000`.
7. `nextReference` rolls back with its transaction (counter does not advance when the transaction fails).
8. Idempotency: first `begin` returns `new`; after `complete`, same key + same hash returns `replay` with the stored response; same key + different hash throws `ConflictError`; `begin` while still in flight returns `in_progress`; 20 concurrent `begin` calls for one new key yield exactly one `new`.
9. Audit read: filters by project and by entity return the right rows in newest-first order and respect the page size.

## Done means
- I have approved the trigger SQL before it was applied.
- `pnpm verify` passes, with the database tests actually executed. Report the number of DB tests run, and confirm the unit project still runs without Docker (`pnpm test:unit`).
- `pnpm db:generate` shows no drift after the custom migration.
- Dependency-cruiser passes with the new features.
- Report: files added, "Deviations and assumptions". Then STOP. Do not start seeds or Stage 2A-3.