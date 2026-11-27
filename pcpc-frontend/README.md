# pcpc-frontend

The PCPC web app: an installable PWA, built phone-first, that people use on site and in the office. Read the
[root README](../README.md) first for the whole picture.

**Stack:** Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS v4, TanStack Query v5, Vitest + Testing Library,
Playwright (`e2e/`), pdf.js for viewing drawings.

> The Next.js version here has breaking changes from older releases. Before writing Next-specific code, read the guide
> in `node_modules/next/dist/docs/` (see `AGENTS.md`).

## 1. Run it locally

Prerequisites: Git, a current Node (the backend uses 26.13.0), pnpm 12.18.0. The **backend must be running** on
`http://localhost:5000` (see `../pcpc-backend/README.md`).

```bash
pnpm install              # also copies pdf.js assets (postinstall)
echo 'BACKEND_URL=http://localhost:5000' > .env      # optional: this is the default
pnpm dev                  # http://localhost:3000
```

Sign in with the user you created in the backend. `.env` and `.env.local` are git-ignored.

| Setting | Purpose |
|---|---|
| `BACKEND_URL` | where `/api/v1/*` is proxied. No trailing slash. Local default `http://localhost:5000`. In production it is `https://pcpc-api.pleng.net`, set in Vercel |
| `DEV_ORIGINS` | hostnames allowed to load the dev server, to test on a phone (below) |

### Testing on a real phone

1. Put the phone on the same Wi-Fi as your computer; find the computer's address (for example `192.168.1.20`).
2. Add `DEV_ORIGINS=192.168.1.20` to `.env`; restart `pnpm dev`.
3. Open `http://192.168.1.20:3000` on the phone (allow the port in the firewall if asked).

The phone never calls the backend directly, so only your computer needs to reach it.

## 2. How it talks to the backend

The browser only calls this app. `next.config.ts` rewrites `/api/v1/*` to `BACKEND_URL`, so the backend's HttpOnly
cookies are first-party: no CORS, no tokens in JavaScript, nothing sensitive in `localStorage`. `lib/api.ts` is the
**only** code that calls the API: it adds the `x-csrf-protection` header to writes, refreshes the session once on a
401, and turns every failure into a typed `ApiError`. Files (photos, documents) go straight to the storage bucket
using links the API signs; see `lib/upload-queue.ts` and `lib/files.ts`.

`BACKEND_URL` is fixed when the app is **built**. Changing it in Vercel needs a redeploy.

## 3. Layout

```
app/                 pages (App Router): login, accept-invite, reset-password, (app)/projects/..., offline, manifest
components/shell/    AppShell, the responsive navigation
components/ui/       Badge, Icon, ResponsiveList (cards on phones, table on tablets), Brand, ...
lib/                 api.ts, session.tsx, portal.ts (per-project role and navigation), queries.ts, and one file per area
                     (follow-up, instruction records, weekly-report, schedule, progress, ...)
tests/               Vitest + Testing Library
e2e/                 Playwright: a fake server and the "nothing is cut off" checks
public/              icons, images
scripts/             copy-pdfjs-assets.mjs, generate-pwa-icons.py (needs Pillow)
docs/                notes on inspection screens, administration and documents
PCPC_Design_System_Guide.md   the design rules
```

Conventions:

* Use **semantic tokens** (`bg-card`, `text-muted-foreground`), never raw colours. The theme is in
  `app/pcpc-theme.css` and `app/globals.css`.
* Pages that read data use TanStack Query hooks from `lib/queries.ts` or the area's own file; do not call `fetch`
  directly.
* The three looks (internal, contractor, client) are worked out **per project** from the person's organisation role on
  that project (`lib/portal.ts`). The backend decides what a person may do; the frontend only hides what they cannot use.
* Build every screen for a phone first (under 768 px: top bar, bottom tab bar, cards), then tablet (rail and tables),
  then desktop (full sidebar, 1024 px and up). Touch devices get 44 px controls; inputs are 16 px on phones so iOS does
  not zoom. A mobile layout is not optional: check each changed screen at about 390 px wide.
* Sections not built yet show as "Soon" instead of a dead link.
* Work saved offline is kept as drafts and sent when the connection returns; check that a changed form still survives
  a refresh.

## 4. Making a change

1. `git pull`, branch if you like (the project has used `ngangadev`).
2. Change the code. Add or update a test next to the area in `tests/`.
3. Look at it in the browser on a desktop width and a phone width.
4. Run the checks:
   ```bash
   pnpm verify        # typecheck, lint, tests, production build. 
   pnpm e2e           # optional Playwright run (needs browsers installed: npx playwright install)
   ```
5. Commit and push. Vercel builds a preview for the branch (a link appears on the commit or pull request).

The preview talks to the **production API and data** unless Vercel is told otherwise. Use demo projects there.

If a screen needs a new endpoint, change and deploy the backend first (see `../pcpc-backend/README.md`, section 7).

## 5. Deploying

The app is hosted on Vercel and deploys on its own:

* a push to any branch gives a **preview**;
* a push or merge to **`main`** gives **production**: `https://sites-inspection.pleng.net`.

```bash
git checkout main && git pull
git merge ngangadev        # or merge a pull request on GitHub
git push                   # Vercel deploys main
```

Then open the site, sign in, check the changed screen on a phone, and look at the deployment's log in Vercel if
anything is odd. To roll back, open Vercel, Deployments, pick the last good one and use "Promote to Production" (or
"Instant Rollback").

Vercel settings (Settings, Environment Variables): `BACKEND_URL=https://pcpc-api.pleng.net` for Production (and Preview
if used). After changing it, redeploy. Domains are under Settings, Domains.

Cookies are tied to the web address a person signed in on: someone signed in on the `*.vercel.app` address is not
signed in on `sites-inspection.pleng.net`. Give people only the real domain.

## 6. App icons and logo

Copy the logo to `public/images/` and set `BRAND_LOGO_SRC` in `components/ui/Brand.tsx`. To regenerate the PWA icons
from a logo, copy it into `brand-assets/` and run `python scripts/generate-pwa-icons.py` (needs Pillow).

## 7. Troubleshooting

| Symptom | Cause and fix |
|---|---|
| Every call fails or "Network error" locally | the backend is not running, or `BACKEND_URL` is wrong. Restart `pnpm dev` after editing `.env` |
| Sign-in loops, or "signed out" at random | you are on a different web address from where you signed in; or the API is down. Check `/api/v1/health` |
| Phone cannot open the dev site | `DEV_ORIGINS` not set, different Wi-Fi, or firewall |
| Vercel build fails but it works locally | run `pnpm verify` (the build step is the same); check Node version and Vercel logs |
| Page looks different from production | a preview or cached build; hard refresh, and remember installed PWAs cache the shell |
| Live site shows errors right after a backend deploy | the API log first: `docker compose logs --tail 50 api` on the server |

## 8. Status

Sign-in, invitations and password reset, projects and team, site inspections and the Site Instruction Book,
instructions with the contractor's answer and verification, suggestions, follow-up groups, weekly reports, progress,
documents, calendar, notifications and administration are built. The weekly report layout is deliberately frozen until
users have written real reports. Remaining ideas and open items are in the project handover documents.
