# PCPC Frontend

Pleng Construction Project Control: the installable web app for site visits, instructions,
defects and project records. Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS v4,
TanStack Query. Talks to `pcpc-backend` only through `/api/v1`.

## Run it

```bash
pnpm install            # or npm install
cp .env.example .env    # BACKEND_URL defaults to http://localhost:5000
pnpm dev                # http://localhost:3000   (start the backend first)
```

Check everything before committing: `pnpm verify` (typecheck, lint, tests, production build).

## How it talks to the backend

The browser only ever calls this app. `next.config.ts` proxies `/api/v1/*` to `BACKEND_URL`, so the
backend's HttpOnly cookies are first-party: no CORS setup, no tokens in JavaScript, nothing in
`localStorage`. `lib/api.ts` adds the `x-csrf-protection` header to every write, refreshes the session
once on a 401, and turns every failure into a typed `ApiError`.

## Phones and tablets

Built for phones and tablets first; desktop is for the office.

| Screen | Layout |
| --- | --- |
| Phone (under 768px) | Top bar, thumb-reach bottom tab bar (first four sections plus "More"), cards instead of tables |
| Tablet portrait (768-1023px) | Top bar and a slim icon rail on the left, tables |
| Tablet landscape and desktop (1024px and up) | Full labelled sidebar |

Any device whose main pointer is a finger gets 44px controls in every portal (not only contractors),
inputs are 16px on phones so iOS does not zoom, and safe areas are respected. The manifest allows any
orientation, because engineers hold tablets in landscape.

### Testing on a real phone or tablet

1. Put the phone on the same Wi-Fi as your computer and find the computer's address (for example `192.168.1.20`).
2. Add `DEV_ORIGINS=192.168.1.20` to `.env` and restart `pnpm dev`.
3. Open `http://192.168.1.20:3000` on the phone. Allow the port through the Windows firewall if asked.

The backend only needs to be reachable from this computer; the phone never calls it directly.

## Look and feel

`app/pcpc-theme.css` and `app/globals.css` are the design system (see `PCPC_Design_System_Guide.md`).
The three looks (internal / contractor / client) are now worked out **per project** from the person's
organisation role on it (`lib/portal.ts`), because the backend has no fixed portal per user. Use the
semantic tokens (`bg-card`, `text-muted-foreground`), never raw colours.

**Logo:** copy `Pleng-logo.jpeg` into `public/images/` and set `BRAND_LOGO_SRC` in
`components/ui/Brand.tsx` to `/images/Pleng-logo.jpeg`. To rebuild the app icons from it, copy the logo
into `brand-assets/` and run `python scripts/generate-pwa-icons.py` (needs Pillow). The icons shipped now are placeholders.

## Layout

```
app/                 pages (login, accept-invite, reset-password, (app)/projects/...)
components/shell/    AppShell: the responsive navigation
components/ui/       Badge, Icon, ResponsiveList (cards on phones, table on tablets), ...
lib/api.ts           the only code that calls the API
lib/session.tsx      who is signed in (cookie-based)
lib/portal.ts        per-project role, permissions and navigation
tests/               Vitest + Testing Library
```

## Phases

| Phase | Scope | State |
| --- | --- | --- |
| F1 | Scaffold, design system, sign-in, invitations, responsive shell, projects, team | Done |
| F2 | Site visits and observations | Next |
| F3 | Instructions: lifecycle, responses, history | |
| F4 | Defects and evidence (camera, upload) | |
| F5 | Documents, meetings and actions, administration | |
| F6 | PWA install, offline drafts and sync | |

Sections not built yet show as "Soon" in the navigation instead of a dead link.
