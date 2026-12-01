# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

# PCPC Backend (PLENG Construction Project Control)

Standalone Express + TypeScript API for a construction project-control PWA.
Read these before any non-trivial work (do not duplicate their content here):
- @docs/requirements/PCPC_Business_Requirements.md  (what the system must do)
- @docs/architecture/PCPC_Backend_Architecture.md   (how it is structured)
- @docs/engineering/PCPC_Engineering_Rules_and_Solutions.md (binding rules 1-16)

Precedence: Business Requirements and Architecture are the source of truth. Engineering Rules add to them. Unapproved business rules stay configurable, never hard-coded.

Stage briefs live in `docs/prompts/` (e.g. `stage-2a-database-foundation.md`); ADRs in `docs/decisions/` (0001-0006 so far). Check the current stage brief before starting work.

## Stack
Node 26.13.0 (`.nvmrc`), pnpm 12.18.0, Express 5, TypeScript strict (ESM, `"type": "module"`), PostgreSQL 18, Drizzle ORM + pg, Zod 4, pino, Vitest + Supertest (real Postgres via Testcontainers for DB tests). API under `/api/v1`.

## Commands
- `docker compose up -d` — local Postgres (host port **5433**, or `PCPC_DB_PORT` if that port is taken; user/db `pcpc`). Copy `.env.example` to `.env` first.
- `pnpm dev` (tsx watch) / `pnpm build` (uses `tsconfig.build.json`) / `pnpm start`
- `pnpm typecheck` / `pnpm lint` / `pnpm test` / `pnpm check:boundaries` / `pnpm format`
- Single test file: `pnpm vitest run tests/unit/env.test.ts`; single test by name: `pnpm vitest run -t "echoes a valid request ID"`
- `pnpm test:unit` / `pnpm test:db` expect Vitest projects named `unit` and `database`, which `vitest.config.ts` does not define yet. Add them before relying on these scripts.
- `pnpm db:generate` (drizzle-kit → `drizzle/migrations/`) / `pnpm db:migrate` / `pnpm db:seed`. The migrate (`src/database/migrate.ts`) and seed (`src/database/seeds/run.ts`) entry points don't exist yet.
CI (`.github/workflows/ci.yml`) runs lint → typecheck → test → check:boundaries. A task is not done until all four pass locally.

## Code layout and conventions
- `src/app.ts` `createApp(options)` builds the app (request-id → pino-http → helmet → cors → cookies → json → rate limit → `/api/v1` → not-found → error handler). `src/server.ts` only listens. Dependencies such as repositories are injected through `AppOptions` → `createV1Router` → `create<Feature>Router(repo)`, so API tests can pass fakes (see `tests/integration/health.test.ts`).
- `health` is the reference feature: routes/controller factories take a repository, and `index.ts` exports only the router factory and public types.
- Relative imports use the `.js` suffix (ESM + TS).
- `src/config/env.ts` validates env with Zod at import time (`parseEnv` is exported for tests). Vitest injects test env vars in `vitest.config.ts`.
- Errors: throw subclasses of `AppError(code, message, httpStatus, details)` from `src/shared/errors/`; `middleware/error-handler.ts` maps them to the error envelope. Use `sendSuccess`/`successEnvelope` from `shared/utils/api-response.ts` for responses.
- Validation: `validateRequest({ body, query, params })` in `middleware/validate-request.ts` replaces `req.*` with parsed Zod output and raises `ValidationError` with `{field, message}` details.
- Schema: Drizzle tables in `src/database/schema/*.ts`, re-exported from `schema/index.ts`. Use helpers from `schema/_helpers.ts` (`uuidPk` (UUIDv7 via `shared/utils/uuid.ts`), `createdAt`/`updatedAt`/`deletedAt` timestamptz, `versionColumn`, `activeColumn`). Enum-like values are `as const` arrays in `src/shared/constants/database.ts`, enforced with `text` + `CHECK` constraints (not pg enums).
- Boundaries: `.dependency-cruiser.cjs` has one rule per feature that limits cross-feature imports to `index.ts`. **When adding a feature, add its rule** (copy the health rule). Files named `*.service.ts` / `*.repository.ts` may not import express.

## Architecture rules (never break)
- Features live in `src/features/<name>/` with routes, controller, service, repository, validation, types and `index.ts`.
- Controllers are thin. Business rules live in services. SQL lives in repositories. Services never import Express.
- Never import another feature's repository. Use that feature's `index.ts` only.
- Services own transactions (`withTransaction`); repositories accept optional `tx`.
- Every protected operation checks permission server-side through the single `can()` policy. No `if (role === ...)` checks elsewhere.
- Workflows are state-machine config files, not scattered conditionals. "Overdue" is computed, not a status.
- Audit entries are written in the same transaction as the change. Never hard-delete business records.
- Never overwrite original contracts, BOQ or approved drawings; use revisions.
- API envelope: `{ success, data, meta }` / `{ success:false, error:{code,message,details}, requestId }`.
- Never log passwords, tokens or cookies. Never store tokens in localStorage.
- Money is `numeric`; timestamps are UTC `timestamptz`; IDs are UUIDv7.

## Business rules to preserve
- Observation, instruction and defect are separate records. No auto-creation or auto-closing between them.
- Acknowledgement is not completion. Evidence is not verification.
- An instruction never changes contract sum, BOQ, completion date or payment.
- ICT admin, PM approval and Main Consultant oversight do not imply technical or contractual approval.
- OCR/AI never issues or approves an instruction.

## Working method
- Work in small stages. For each stage: propose a short plan first, wait for approval, then implement.
- Do only what the current stage asks. Do not add dependencies or features not requested.
- Write tests alongside code, and permission tests before feature code.
- Record notable decisions as short ADRs in `docs/decisions/`.
- When something is ambiguous or conflicts with the docs, stop and ask instead of guessing.
- At the end of a stage, report: what changed, deviations/assumptions, and verification results.
- When I say to stop and show something before an action (migrations, SQL, destructive commands), stop. Never apply, run or commit that action until I explicitly approve.
