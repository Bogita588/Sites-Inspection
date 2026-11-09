# Stage 2A: Database Foundation

Stage 1 is complete. This stage builds the DATABASE FOUNDATION only. No HTTP endpoints, no authentication, no `can()` yet.
Follow CLAUDE.md and the engineering rules. Start in plan mode: give a short plan (tables, files, risks), wait for approval, then implement.

## New dependencies (only these)
`uuidv7`; dev: `testcontainers`, `@testcontainers/postgresql`. Use the Drizzle ORM / drizzle-kit already installed.

## Global schema conventions (every table)
- Primary keys: UUIDv7 generated in the application via a shared helper `src/database/schema/_helpers.ts` (e.g. `uuidPk()`), column type `uuid`.
- snake_case columns, plural snake_case table names.
- Timestamps `timestamptz` (UTC). Every mutable table has `created_at`, `updated_at` (default now()) and `version integer not null default 1`. Calendar dates use `date`.
- No hard deletes: mutable business tables get nullable `deleted_at`. Lookup tables don't need it.
- Add foreign keys, unique, check constraints and indexes wherever they enforce a real rule. Name constraints explicitly.
- Enums: Postgres text columns with CHECK constraints (not native enums). Define allowed values once in TypeScript constants and reuse them for the CHECK and the types.
- One schema file per table group under `src/database/schema/`, re-exported from `src/database/schema/index.ts`.

## Tables

### Organisations and users
1. `organisations`: id, name, type (`pleng`|`client`|`contractor`|`other`), registration_number (null), contact_email (null), contact_phone (null), is_active, standard columns. Unique on lower(name) among non-deleted rows.
2. `disciplines` (lookup): id, key (unique), name, is_active. Seed: architecture, civil_structural, services_engineering, quantity_surveying, project_management, main_consultant_engineering, ict.
3. `users`: id, organisation_id (FK, required), email (stored lowercase; unique index on lower(email) among non-deleted rows), password_hash (nullable; invited users have none), full_name, phone (null), primary_discipline_id (null FK), status (`invited`|`active`|`disabled`), last_login_at (null), failed_login_count (default 0), locked_until (null), standard columns. General repository queries must never select password_hash; provide a dedicated repository method for the auth feature to use later.

### Roles and permissions (data-driven, Rule 1)
4. `roles`: id, key (unique), name, description, scope (`system`|`project`), is_system_defined, standard columns.
5. `permissions`: id, key (unique, format `resource:action`, e.g. `instruction:issue`), resource, action, description.
6. `role_permissions`: role_id, permission_id, composite PK, FKs.
7. `user_system_roles`: user_id, role_id (role scope must be `system`), granted_by, granted_at; composite PK. For platform-wide roles such as ICT admin. System roles grant NO engineering authority.

### Projects and membership
8. `projects`: id, reference (unique, e.g. `PRJ-2026-001`), name, description (null), location_text (null), lifecycle_phase (`scoping`|`design`|`tendering`|`implementation`|`completion`), status (`active`|`on_hold`|`completed`|`archived`), planned_start_date (date, null), planned_end_date (date, null), standard columns.
9. `project_organisations`: id, project_id, organisation_id, project_role (`client`|`contractor`|`consultant`), standard columns. Unique (project_id, organisation_id, project_role).
10. `project_members`: id, project_id, user_id, role_id (role scope must be `project`), discipline_id (null FK; discipline acted in ON THIS PROJECT), project_organisation_id (FK), status (`active`|`ended`), started_at, ended_at (null), standard columns. Unique (project_id, user_id, role_id). Index (user_id, project_id). The user's organisation must match the project_organisation's organisation: enforce in the service layer later and leave a code comment. Membership is NOT site visit attendance; do not model attendance here.

### Cross-cutting
11. `audit_logs` (append-only): id, occurred_at (default now()), actor_user_id (null FK for system actions), action (e.g. `project.created`), entity_type, entity_id, project_id (null), previous_value (jsonb null), new_value (jsonb null), reason (null), request_id (null), metadata (jsonb null). Indexes: (project_id, occurred_at), (entity_type, entity_id), (actor_user_id, occurred_at). No updated_at, version or deleted_at.
12. `idempotency_keys`: id, key, user_id, request_hash, response_status (null), response_body (jsonb null), created_at, expires_at. Unique (user_id, key). Index on expires_at.
13. `reference_counters`: project_id, record_type, last_number (default 0); composite PK (project_id, record_type).

## Audit immutability (mandatory)
Custom SQL migration that adds a trigger on `audit_logs` raising an exception on UPDATE, DELETE and TRUNCATE for every role.
Also add, in a separate clearly commented SQL file (`drizzle/sql/` or `docs/`, NOT auto-applied), the production hardening: separate `pcpc_migrator` and `pcpc_app` roles and `REVOKE UPDATE, DELETE, TRUNCATE ON audit_logs FROM pcpc_app`. Explain in an ADR why both layers exist.

## Shared helpers
- `src/database/transaction.ts`: a `Tx`/`DbExecutor` type (root instance or transaction) and `withTransaction(async (tx) => ...)`. Repositories accept an optional `tx`, defaulting to the root instance. Services own transaction boundaries.
- `src/shared/utils/uuid.ts`: `newId()` returning a UUIDv7.
- `src/features/reference-counters/`: public `nextReference(tx, projectId, recordType)` using a single `INSERT ... ON CONFLICT DO UPDATE SET last_number = reference_counters.last_number + 1 RETURNING last_number`. Prefix map: `site_visit`->`SV`, `instruction`->`INS`, `defect`->`DEF`, `observation`->`OBS`; zero-pad to 4 digits (`SV-0012`). Never MAX()+1. `tx` is a required argument.
- `src/features/audit-logs/`: public `recordAudit(tx, entry)`; `tx` is mandatory so an audit entry can never be written outside the transaction of the change it records. Repository method for later paginated reads (filter by project/entity). Expose only via `index.ts`. No HTTP routes yet.
- `src/features/idempotency/`: repository + service with `begin(userId, key, requestHash)`, `complete(...)`, `find(...)`. Same key + same hash returns the stored response; same key + different hash throws `ConflictError`. Do not wire into any route yet.

## Seeds (idempotent, re-runnable; script `db:seed`)
In `src/database/seeds/`:
- Disciplines (above).
- Roles. System scope: `ict_admin`. Project scope: `project_manager`, `consultant`, `main_consultant_engineer`, `clerk_of_works`, `contractor_representative`, `client_representative`.
- Permissions and role-permission mappings defined ONLY in `src/database/seeds/config/permissions.catalog.ts` and `src/database/seeds/config/role-permissions.config.ts`. Provisional catalog: project (view, edit, manage_members), site_visit (request, approve, view, record), sim_page (upload, view), instruction (view, create, issue, acknowledge, respond, verify), defect (view, create, assign, respond, verify), progress (view, submit, review), document (view, upload, manage), user (view, manage), audit (view). Map to roles following Section 18.7 of the Business Requirements. Banner comment at the top of both files: "PROVISIONAL. Not approved PLENG policy. Edit config and re-run seed to change." ICT admin must have no instruction:issue, instruction:verify or other engineering-authority permission.
- The seed runner upserts by key, adds missing mappings, and removes mappings no longer in config for `is_system_defined` roles only. Running twice changes nothing.
- Do NOT seed any user or password yet.

## Test harness (real PostgreSQL via Testcontainers)
- `tests/setup/`: Vitest global setup starting a Postgres container, applying all migrations, exposing the connection URL to tests. This replaces the fixed `pcpc_test` URL in `vitest.config.ts`; do not create a `pcpc_test` database in docker compose.
- Helpers: `resetDatabase()` (truncate non-lookup tables between tests; audit_logs truncation uses a test-only path that temporarily disables the trigger, clearly commented) and factories for organisation, user, project, project member.
- Keep DB-free unit tests fast and separate from DB tests (e.g. `*.db.test.ts`).
- Update the GitHub Actions workflow so DB tests run.

## Required tests (real PostgreSQL)
1. Migrations apply cleanly to an empty database; `db:generate` shows no drift afterwards.
2. Seed runs twice with identical results; ICT admin has no engineering-authority permissions.
3. Constraints: duplicate lowercase email rejected (allowed again after soft delete); duplicate project reference rejected; a system role cannot be used in project_members (database-level check or trigger if feasible, otherwise document why not); duplicate (project_id, user_id, role_id) rejected; one user can hold two different roles on one project.
4. Audit: insert works; UPDATE, DELETE and TRUNCATE all fail; an audit entry written inside `withTransaction` rolls back together with the change when the transaction fails.
5. Reference counter: 50 concurrent `nextReference` calls (real parallel promises, not a loop) for one project and type give 50 unique, gap-free sequential numbers; separate projects and types count independently.
6. Idempotency: same key and hash returns the stored response; same key and different hash throws `ConflictError`; expiry index exists.
7. `withTransaction`: a thrown error rolls back all writes made through repositories sharing the same `tx`.

## Documentation
- Update README (new scripts; Docker must be running for tests).
- ADRs: 0007 UUIDv7 primary keys, 0008 audit immutability (trigger plus role revocation), 0009 data-driven roles and permissions with system and project scopes, 0010 text+CHECK instead of native enums.
- `docs/data-model.md` with a table list and a Mermaid ER diagram.

## Done means
`pnpm install`, `pnpm db:generate`, `pnpm db:migrate`, `pnpm db:seed`, `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm check:boundaries` all pass.
Finish with a short report: files changed, "Deviations and assumptions", and verification results. Then STOP. Do not start authentication, `can()` or any HTTP endpoints.