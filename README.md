# Site-Inspection (PCPC: PLENG Project Control)

PCPC is PLENG Limited's construction project-control platform. PLENG's consultants, the contractor, the client and the
beneficiary work on each project in one place: inspections written on site (the digital Site Instruction Book),
instructions and their follow-up, suggestions, weekly clerk-of-works reports, progress, documents, and email and bell
alerts. People see only what their role allows.

This repository holds both halves of the system. **Read this file first**, then the README of the half you are changing.

| Folder | What it is | Stack | Hosted on |
|---|---|---|---|
| [`pcpc-backend/`](pcpc-backend/README.md) | The API, the database and the deployment scripts | Node 26, Express 5, TypeScript, PostgreSQL 18, Drizzle | A Contabo VPS, in Docker, behind Traefik |
| [`pcpc-frontend/`](pcpc-frontend/README.md) | The web app (an installable PWA used mostly on phones) | Next.js 16, React 19, Tailwind 4, TanStack Query | Vercel |

```
Browser ──► Vercel (pcpc-frontend)  ──/api/v1/* proxied──►  https://pcpc-api.pleng.net  (Traefik, HTTPS)
   │                                                              │
   │                                                              ▼
   └── photos and documents, direct, short-lived links ──►  API container ──► Postgres container
        Contabo Object Storage (private bucket)             (same VPS; Postgres is not reachable from outside)
```

The browser only ever talks to the web app. The web app forwards `/api/v1/*` to the API, so the login cookies are
first-party. Files go straight between the browser and the storage bucket using links the API signs.

## Environments

| Environment | Web app | API | Database | Branch |
|---|---|---|---|---|
| Local | `http://localhost:3000` | `http://localhost:5000` | Docker Postgres on port 5433 | any |
| Preview | a Vercel preview URL for each pushed branch | production API | **production data** | `ngangadev` and others |
| Production | `https://sites-inspection.pleng.net` | `https://pcpc-api.pleng.net` | the VPS database | `main` |

Two things to know about previews:

* A Vercel preview uses the **production API and database** unless you override `BACKEND_URL` for previews in Vercel.
  Anything you save in a preview is real data. Use a demo project when testing.
* Sign-in belongs to one web address: a person signed in on one URL is not signed in on another.

## Get started in 30 minutes

You need Git, Node.js 26.13.0 (`.nvmrc`), pnpm 12.18.0 and Docker. On Windows use Git Bash.

```bash
git clone <repository-url> Site-Inspection      # ask the previous developer for the URL
cd Site-Inspection

# 1. Backend: database, tables, reference data, first user, API on :5000
cd pcpc-backend
pnpm install
cp .env.example .env              # then edit it: see pcpc-backend/README.md
docker compose up -d              # local Postgres on :5433
pnpm db:migrate && pnpm db:seed
pnpm user:create --email you@example.com --name "Your Name" --org PLENG --org-type pleng \
                 --password "choose-a-password" --system-role ict_admin   # local only
pnpm dev                          # leave running

# 2. Frontend: in a second terminal
cd ../pcpc-frontend
pnpm install
echo 'BACKEND_URL=http://localhost:5000' > .env   # optional: this is the default
pnpm dev                          # http://localhost:3000 , sign in with the user you just made
```

For a project full of demo records and one account per role, see "Demo data" in
[`pcpc-backend/README.md`](pcpc-backend/README.md).

## Making and shipping a change

1. **Branch.** Work on a branch (the project has used `ngangadev`). Pull first: `git pull`.
2. **Change the code.** Backend changes that touch the database need a migration (see the backend README).
3. **Check it.** Run `pnpm verify` in each half you touched. Backend is slow (several minutes), because the database
   tests start real Postgres containers. Frontend is faster. Do not push red.
4. **Commit and push.** `git push` starts a Vercel preview of the frontend and the GitHub CI run for the backend.
5. **Ship the frontend.** Merge the branch into `main`. Vercel deploys `main` to production by itself. If you changed
   only the frontend, you are done. If the frontend needs backend changes, ship the backend first.
6. **Ship the backend.** SSH to the server and run the deploy steps in the backend README. **Order matters: pull,
   back up, build the image, then migrate, then restart.** Migrating before building uses the old image and silently
   applies nothing.
7. **Check it live.** Open the production site, sign in, and open the screen you changed. Read the API log:
   `docker compose logs --tail 50 api`.

```bash
# the server part, in short (full explanation in pcpc-backend/README.md)
ssh <you>@<server>
cd ~/app && git pull
cd pcpc-backend/deploy
./backup.sh
docker compose up -d --build
./migrate.sh && ./db-init.sh after
./seed.sh                           # only if the release changed roles or permissions
docker compose up -d
docker compose logs --tail 20 api
```

## Who and what you need access to

| Access | For | Who gives it |
|---|---|---|
| The GitHub repository (this one) | the code | the repository owner |
| Vercel project (web app) | deployments, environment variables, domains | the Vercel owner |
| SSH to the VPS, with your own key | deploying the API | the server's administrator. Nobody shares a login or key |
| Contabo panel | VPS and the object storage bucket | PLENG ICT |
| Mailgun (or the Google Workspace mailbox) | outgoing email | PLENG ICT |
| DNS for `pleng.net` | the two web addresses and email records | PLENG ICT |
| Secrets (`deploy/.env` on the server) | all passwords and keys | live only on the server. Never in Git, chat or screenshots |

The VPS is **shared with other PLENG applications** behind one Traefik proxy. The rules for working on it are at the
top of `pcpc-backend/deploy/DEPLOYMENT.md`. The short version: never publish ports, never touch Traefik, never run
`docker system prune` or `docker compose down -v`.

## Where things are documented

| Need | Read |
|---|---|
| Backend setup, structure, rules, deploying | [`pcpc-backend/README.md`](pcpc-backend/README.md) |
| Building the server from nothing | `pcpc-backend/deploy/DEPLOYMENT.md` |
| Frontend setup, structure, how it talks to the API | [`pcpc-frontend/README.md`](pcpc-frontend/README.md) |
| What the system must do | `pcpc-backend/docs/requirements/PCPC_Business_Requirements.md` |
| How the backend is built, and the binding engineering rules | `pcpc-backend/docs/architecture/` and `docs/engineering/` |
| Why a big decision was made | `pcpc-backend/docs/decisions/` |
| Look and feel | `pcpc-frontend/PCPC_Design_System_Guide.md` |
| A demo for stakeholders | `pcpc-backend/deploy/SHOWCASE.md` |

The project documents kept in the Claude project "PLENG CONSTRUCTION PROJECT CONTROL (PCPC)" (build log, handover
list, notification design, report design, live-test findings) record the reasoning behind recent work. Ask the previous
developer for access.

## The roles, in one paragraph

Every person belongs to an organisation and, on each project, has a role. **Project Manager** runs the project: team,
inspections, verification, report sign-off. **Project Lead** (system role `main_consultant`) sees every project and
writes in the Site Instruction Book without being added. **Consultants** (including the quantity surveyor, who is a
consultant whose discipline is Quantity surveying) write observations and instructions. The **Clerk of Works** is
PLENG's person on site, placed on the client's side: writes on inspections, verifies work, writes the weekly report.
**Contractor representatives** answer instructions and report work. **Client and beneficiary representatives** follow
the project and make suggestions. The **ICT administrator** (system role `ict_admin`) manages people, organisations,
settings and email, and has no engineering authority. Role and permission rules live in
`pcpc-backend/src/database/seeds/config/role-permissions.config.ts`.

## Ways of working that this project follows

* **Vertical, MVP-first.** Build one complete, usable workflow at a time across screen, API, data and tests, not wide
  layers. Keep each change small. Defer what real use has not yet demanded.
* **Delivery in drops.** Changes have been delivered as named archives (for example `pcpc-rep-form2b.tar.gz`) extracted
  over the working copy, with ordered commands. Normal branches and pull requests work just as well.
* **No hard-coded business rules that PLENG has not approved.** Keep them configurable.
* **Security basics stay on:** every route checks permission, writes are audited, secrets stay out of Git.

## When something looks wrong

| Symptom | First thing to check |
|---|---|
| Every page shows an error after a deploy | `docker compose logs --tail 50 api` on the server. A `column ... does not exist` means migrations did not run from the new image: `./migrate.sh` again |
| Cannot sign in on the live site | `https://pcpc-api.pleng.net/api/v1/health` (should be 200). Then Vercel `BACKEND_URL` |
| Uploads fail | storage CORS: `docker compose run --rm tools node scripts/storage-selftest.mjs` |
| No emails arrive | Administration, Settings: is the master email switch on, and is a sender set up? |
| Vercel build fails | run `pnpm verify` locally in `pcpc-frontend` |

More in the backend README.
