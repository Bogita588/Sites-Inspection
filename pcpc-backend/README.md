# pcpc-backend

The API, database and deployment scripts for PCPC (PLENG Project Control). Start with the
[root README](../README.md) for the whole picture. This file covers everything you need to run, change, test and
deploy the backend.

**Stack:** Node 26.13.0 (`.nvmrc`), pnpm 12.18.0, Express 5, strict TypeScript (ESM), PostgreSQL 18, Drizzle ORM,
Zod 4, pino, Vitest + Supertest, dependency-cruiser, PDFKit (reports and books), sharp (images), Mailgun or SMTP (email).
Everything is under `/api/v1`. Health check: `GET /api/v1/health`.

## 1. Run it locally

Prerequisites: Git, Node 26.13.0, pnpm 12.18.0 (`npm i -g pnpm@12.18.0`), Docker (for Postgres and for the database
tests).

```bash
pnpm install
cp .env.example .env
docker compose up -d        # Postgres 18 on localhost:5433 (user, password, database: pcpc / pcpc_dev_password / pcpc). Port taken? Set PCPC_DB_PORT=5435 (and use it in DATABASE_URL)
pnpm db:migrate             # creates all tables
pnpm db:seed                # roles, permissions, disciplines (safe to repeat)
pnpm user:create --email you@example.com --name "Your Name" --org PLENG --org-type pleng \
                 --password "at-least-6-chars" --system-role ict_admin
pnpm dev                    # http://localhost:5000 , reloads on change
```

Edit `.env` so that `DATABASE_URL=postgresql://pcpc:pcpc_dev_password@localhost:5433/pcpc` (check it matches
`docker-compose.yml`) and `CORS_ORIGINS=http://localhost:3000`. Check: `curl localhost:5000/api/v1/health`.

Create more people through the app (Administration, People) or with `pnpm user:create` again. Use `--system-role
main_consultant` for a Project Lead. Do not run `user:create` on the server by hand (see section 7).

Files (photos, documents) need an S3-compatible bucket. Without `S3_*` settings the app runs, but uploads fail. For
local work either point `S3_*` at a test bucket or leave uploads untested. Email is log-only until the `MAILGUN_*` or
SMTP settings are set (nothing is sent; the message is written to the log).

Reset your local database when you want a clean start: `node scripts/local-wipe.mjs` (read the file first; it is
for local use only).

### Demo data

`deploy/showcase.sh` (server) runs `scripts/showcase-setup.mjs`: a clearly named "Showcase" project, one account
per role and a believable story of records. See `deploy/SHOWCASE.md`. For a local demo, run the script with `node`
against your local API (`SHOWCASE_API=http://localhost:5000/api/v1 ADMIN_EMAIL=... ADMIN_PASSWORD=... BASE_EMAIL=you@gmail.com node scripts/showcase-setup.mjs`).

## 2. Settings (`.env`)

Read and validated in `src/config/env.ts`. The API refuses to start with a bad value and says which one.

| Variable | Purpose | Notes |
|---|---|---|
| `NODE_ENV` | `development`, `test`, `production` | production tightens checks |
| `PORT` | HTTP port | 5000 |
| `DATABASE_URL` | Postgres URL | in production the API connects as the restricted `pcpc_app` login |
| `CORS_ORIGINS` | allowed web origins, comma separated | `http://localhost:3000` locally |
| `LOG_LEVEL` | pino level | `info` |
| `COOKIE_DOMAIN`, `COOKIE_SECURE` | session cookies | `COOKIE_SECURE=true` in production |
| `JWT_ACCESS_SECRET` | 32+ characters | a dev default exists; production must set its own |
| `ACCESS_TOKEN_TTL_SECONDS`, `REFRESH_TOKEN_TTL_DAYS` | session lengths | 900 s and 14 days |
| `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | file storage (Contabo Object Storage in production) | bucket must be private |
| `UPLOAD_URL_TTL_SECONDS`, `DOWNLOAD_URL_TTL_SECONDS`, `MAX_UPLOAD_MB`, `MAX_VIDEO_MB` | signed-link life and size limits | |
| `MAILGUN_API_KEY`, `MAILGUN_DOMAIN`, `MAILGUN_FROM`, `MAILGUN_API_URL` | notification email. Set all or none | master switch is in Administration, Settings |
| `ACCOUNT_MAILGUN_*` | invitations and password resets. Set all or none | not affected by the master switch |
| `SMTP_HOST/PORT/USER/PASSWORD/FROM` | Google Workspace sender (app password) | optional |
| `APP_BASE_URL` | where links in emails open | defaults to the first `CORS_ORIGINS` |
| `RATE_LIMIT_MAX` | general limit per 15 minutes, shared by all visitors | default 300; the server raises it |

Production settings live in `deploy/.env` **on the server only**. `.env` files are git-ignored. Never commit or paste a
secret; if one leaks, rotate it.

## 3. How the code is laid out

```
src/
  app.ts, server.ts      app factory (middleware order) and the listener
  config/                env, database pool, CORS, cookies, logger
  database/
    schema/*.ts          Drizzle tables (one file per area), re-exported from schema/index.ts
    migrations (../drizzle/migrations)  generated SQL, numbered 0001 ...
    seeds/               permissions.catalog.ts, role-permissions.config.ts, run.ts
    scripts/             create-user.ts, backfill-images.ts
  features/<name>/       one folder per feature: routes, controller, service, repository, validation, types, index.ts
  infrastructure/        email, storage (S3), queue, ocr, integrations
  middleware/            request id, validation, rate limit, error handler
  shared/                errors, constants, helpers
tests/                   unit (*.test.ts) and database (*.db.test.ts, real Postgres via Testcontainers)
deploy/                  docker-compose.yml, scripts, DEPLOYMENT.md, SHOWCASE.md
drizzle/sql/production-hardening.sql   the three database logins and what each may do
docs/                    requirements, architecture, engineering rules, decisions, drop notes
assets/                  fonts and images used by PDFs (including the weekly report)
```

Features include: auth, authorization, users, organisations, projects, project-overview, project-phases, site-visits,
observations, site-instructions, instruction-records/replies/emails, sim (the Site Instruction Manual), sim-access,
visit-followup, suggestions, notifications, alerts, home, calendar, documents, attachments, progress, oversight,
settings, audit-logs, record-removal, idempotency, health.

### Rules that are enforced (read `docs/engineering/PCPC_Engineering_Rules_and_Solutions.md`)

* **A layered feature.** Routes, then controller, then service, then repository. Services and repositories never import
  `express`.
* **Features talk to each other only through `index.ts`.** `pnpm check:boundaries` fails otherwise. When you add a
  feature, add its rule in `.dependency-cruiser.cjs` (copy an existing one).
* **Every route checks permission.** Permissions are in `src/database/seeds/config/permissions.catalog.ts`; roles get
  them in `role-permissions.config.ts`. A person's rights on a project come from their role on that project.
* **Every write is audited**, and removals are soft (see `record-removal`).
* **Validate input with Zod** (`validateRequest({ body, query, params })`). Throw `AppError` subclasses; the error
  handler produces the standard envelope (`{ success, data }` or `{ success: false, error }`).
* **Relative imports end in `.js`** (ESM).
* **Business rules PLENG has not approved are configuration, not code.**
* Enum-like values are `as const` arrays plus a `CHECK` constraint, not Postgres enums.
* The weekly report keeps its content as JSONB per report (`report-template.ts` lists the sections), derived numbers are
  computed on the server, and its PDF is drawn with PDFKit.

## 4. Making a change

### A change without a database change

1. Edit the feature. Add or update tests in `tests/`.
2. `pnpm verify` (see section 5).

### A change to the database

1. Edit the table in `src/database/schema/`.
2. Generate the migration. Use a descriptive name:
   ```bash
   DATABASE_URL=postgresql://pcpc:pcpc_dev_password@localhost:5433/pcpc npx drizzle-kit generate --name short_description
   ```
   This writes `drizzle/migrations/00NN_short_description.sql` and updates `drizzle/migrations/meta/`. **Read the SQL.**
   Commit all of it, including `meta/`.
3. Apply it locally: `pnpm db:migrate`.
4. New table? The API login must be granted it. `drizzle/sql/production-hardening.sql` grants on all tables, so the
   deploy step `./db-init.sh after` covers it. Never give the API login `DELETE` or `CREATE`.
5. Never edit a migration that has already been deployed. Add a new one.
6. New permission or a changed role? Edit the two files in `src/database/seeds/config/`, run `pnpm db:seed` locally,
   and remember the production seed step.

### A new feature

Copy the shape of a small one (`suggestions` is a good model): schema, repository, service, controller, routes,
validation, `index.ts`, a boundary rule, a permission, a test. Register the router in `src/routes`.

## 5. Checks

```bash
pnpm typecheck     # tsc
pnpm lint          # eslint
pnpm test          # unit + database projects; the database ones start Postgres containers (Docker must run)
pnpm check:boundaries
pnpm verify        # all of the above, in order.
```

Single file: `pnpm vitest run tests/unit/env.test.ts`; by name: `pnpm vitest run -t "some name"`.
`pnpm test:unit` skips the slow database tests: fine while working, but run `pnpm verify` before pushing.
GitHub Actions (`.github/workflows/ci.yml`) runs lint, typecheck, test and boundaries on every push.

If Docker is not available, the database tests cannot run: run the unit tests, say so in your commit message, and let
CI run the rest.

## 6. Branches and releases

Work on a branch (the project has used `ngangadev`). `main` is what production runs. The frontend deploys from `main`
through Vercel; the backend deploys by hand on the server (next section), from whichever branch the server has checked
out (check with `git branch` on the server, and keep it on `main` once the branch is merged).

```bash
git checkout main && git pull
git merge ngangadev           # or open a pull request on GitHub
git push
```

## 7. Deploying to the server

The server is a shared Contabo VPS. The API and its Postgres run in Docker (`deploy/docker-compose.yml`), joined to
Traefik's `intranet` network. **Read the rules at the top of `deploy/DEPLOYMENT.md` before touching it.** In short:

* never publish ports, never stop or reconfigure Traefik,
* never `docker system prune`, `docker image prune -a`, `docker volume prune` or `docker compose down -v`,
* use your own SSH login and key; never share one,
* one-off commands run through the `tools` service, never `docker compose run api ...`.

The deploy folder is `~/app/pcpc-backend/deploy`. Scripts read `deploy/.env` themselves.

### The normal deploy

```bash
ssh <your-user>@<server>
cd ~/app && git pull                          # code
cd pcpc-backend/deploy
./backup.sh                                   # ALWAYS first. Prints "backup ok"
docker compose up -d --build                  # build the new image and start it
./migrate.sh                                  # apply new migrations, FROM THE NEW IMAGE
./db-init.sh after                            # re-grant permissions; every line must say ok
./seed.sh                                     # only if roles or permissions changed
docker compose up -d
docker compose ps                             # api should become "healthy" (about a minute)
docker compose logs --tail 20 api             # no errors
curl -i https://pcpc-api.pleng.net/api/v1/health    # 200
```

**The order is the rule.** `migrate.sh` runs inside the image. If you migrate before building, it runs the old
image's migrations, applies nothing, and the new code then fails with `column "..." does not exist`. If you see that:
build, then run `./migrate.sh` again, then `docker compose up -d`.

Frontend changes need no server step. If the release needs both, deploy the backend first (the new frontend may call
endpoints the old API does not have), then merge the frontend.

### Rolling back

* Code only (no migration in the release): `git checkout <previous-commit>`, then `docker compose up -d --build`.
* With a migration: do not try to reverse it by hand. Restore the backup taken in the first step onto a scratch
  database, check it, and decide with the team. The restore recipe is in `deploy/DEPLOYMENT.md`, Part 8.
* Old images stay on the server for fast rollback, which is why pruning is forbidden.

### First-time server set up, or another environment

Follow `deploy/DEPLOYMENT.md`, Parts 1 to 8, in order. In outline: DNS, VPS, bucket; Docker and a deploy user; clone;
`./init-env.sh` (generates every password) and fill in the S3 keys; `docker compose build api`; `./db-init.sh before`;
`./migrate.sh`; `./db-init.sh after`; `./seed.sh`; `./create-admin.sh`; `docker compose up -d`; storage CORS and
self-test; Vercel `BACKEND_URL`; nightly backup in cron.

### Scripts in `deploy/`

| Script | What it does |
|---|---|
| `init-env.sh` | creates `.env` with generated secrets. Refuses to overwrite |
| `db-init.sh before` / `after` | creates the two restricted logins and locks the database down / grants and verifies permissions |
| `migrate.sh` | runs migrations as the `pcpc_migrator` login |
| `seed.sh` | seeds roles, permissions and disciplines as the migrator (the API login cannot delete) |
| `create-admin.sh [ict_admin\|main_consultant]` | creates a real account, hiding the password. Never use `pnpm user:create --password` by hand: it prints the password |
| `reset-password.sh <email>` | prints a one-time link for someone who has an account but cannot sign in. No email is sent; pass the link on yourself |
| `backup.sh` | dumps the database, checks it, keeps 14 days locally and 30 days in the bucket. Run daily from cron |
| `showcase.sh` | demo project and accounts |

The database has three logins: the administrator (set-up and backups), `pcpc_migrator` (creates tables) and
`pcpc_app` (what the API runs as; cannot drop, create or delete audit data). Use `$POSTGRES_USER` and `$POSTGRES_DB`
from `.env` for a manual `psql`; the user is **not** `postgres`.

```bash
set -a; . ./.env; set +a
docker compose exec -T db psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "select count(*) from users"
```

## 8. Troubleshooting

| Symptom | Cause and fix |
|---|---|
| `column "x" does not exist` | migrations did not run from the new image. Build, then `./migrate.sh` |
| `permission denied for table x` | run `./db-init.sh after` |
| `permission denied` during seed | you ran it as the API login. Use `./seed.sh` |
| API restarts in a loop | bad `.env` value; the first lines of `docker compose logs api` name it |
| 502 from the site | API not running: `docker compose ps`, `docker compose logs api` |
| 429 Too many requests for everyone | raise `RATE_LIMIT_MAX` in `.env`, then `docker compose up -d --force-recreate api` |
| Uploads fail | `docker compose run --rm tools node scripts/storage-selftest.mjs` |
| No email | Administration, Settings: master switch and sender; then the email outbox in the API log |
| Local tests hang or fail to start | Docker is not running |

## 9. Known limitations

* All visitors reach the API through Vercel, so rate limits count the web app's address, not each person. The proper
  fix is for the web app to pass the visitor's address with a shared secret. Not done yet.
* Files in the bucket are not backed up by `backup.sh`.
* Email: SPF, DKIM and DMARC for `pleng.net` need setting up at the DNS host before email is reliable for real use.
* Weekly report content is deliberately frozen until real users have written some; extras are listed in the project
  handover documents.
