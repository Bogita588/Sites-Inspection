# PCPC Backend

Initial backend foundation for PLENG Construction Project Control. This repository intentionally contains no business-domain tables, authentication, or business features. The only feature is health.

## Prerequisites

- Node.js 26.13.0 (Active LTS) and npm
- pnpm 12.18.0 (install globally with `npm install --global pnpm@12.18.0`)
- Docker Engine/Desktop with Compose

## Setup

```bash
npm install --global pnpm@12.18.0
pnpm install
cp .env.example .env
docker compose up -d
pnpm dev
```

## Environment variables

| Variable | Purpose | Example |
|---|---|---|
| `NODE_ENV` | Runtime environment | `development` |
| `PORT` | HTTP port | `5000` |
| `DATABASE_URL` | PostgreSQL connection URL | `postgresql://pcpc:...@localhost:5432/pcpc` |
| `CORS_ORIGINS` | Comma-separated allowed origins | `http://localhost:3000` |
| `LOG_LEVEL` | Pino log level | `debug` |
| `COOKIE_DOMAIN` | Optional cookie domain | blank for local development |
| `COOKIE_SECURE` | Whether cookies require HTTPS | `false` locally |

## Scripts

- `pnpm dev` — development server with reload
- `pnpm build` / `pnpm start` — compile and run production build
- `pnpm lint`, `pnpm format`, `pnpm typecheck` — code quality
- `pnpm test`, `pnpm test:watch` — tests
- `pnpm check:boundaries` — dependency boundary checks
- `pnpm db:generate`, `pnpm db:migrate` — Drizzle migrations (no schema tables are defined yet)

## PostgreSQL

Run `docker compose up -d` to start local PostgreSQL. The database is persisted in the named volume `pcpc_postgres_data`. Stop it with `docker compose down`; remove its data only with `docker compose down -v`.

## Structure

- `src/config` — environment, database pool, CORS, cookies, logger
- `src/database` — Drizzle connection and future schema/migrations/seeds
- `src/features/health` — liveness and readiness endpoints
- `src/middleware` — request ID, validation, rate limiting, errors
- `src/shared` — shared errors, types and response helpers
- `src/infrastructure` — reserved integration boundaries; currently empty
- `tests` — unit, integration and end-to-end tests
- `docs/decisions` — architecture decision records

## API

- `GET /api/v1/health` — liveness, no database query
- `GET /api/v1/health/ready` — readiness, executes `SELECT 1`

All API success and error responses use the envelope defined in the architecture brief.
