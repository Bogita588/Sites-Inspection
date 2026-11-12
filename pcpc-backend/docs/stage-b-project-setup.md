# Stage B: starting and running a project's setup

Built on the confirmed defaults D4 to D7. Stage A must be applied first: this package builds on it.

## What it delivers

| Decision | As built |
|---|---|
| D4 | Any **consultant** (and any project manager) can start a project, and is placed on it as its project manager with their own organisation as the consultant. |
| D5 | Only the project's **project manager** edits the project's details and its parties (organisations and people). The main consultant engineer and consultants no longer can. The **administrator keeps an audited override** for support. A new `PATCH /projects/:id` edits the details: it is versioned (a stale edit is refused), every change is recorded with its before, after and optional reason, and the reference can never change. |
| D6 | A project manager can **create organisations** (client, contractor, other) while setting up a project. They are saved once and appear in the list for every project from then on, grouped by kind, so a client entered once is in the dropdown next time. A name already taken (whatever the capitals) is refused. PLENG's own organisations stay with the administrator. |
| D7 | Existing registered people only. A project manager looks people up and adds them to the project. Inviting brand-new people from the Team screen is not part of this stage. |
| Safety | A project **always keeps a project manager**: removing the only one is refused until another has been added. |

On the screen: the Team page now has **Edit project details**, **Add organisation** (choose from the list, or add a new one) and **Add person**, shown only to those who may use them. Everyone else sees the team and a note saying who can change it.

## Permissions that changed

| Role | Change |
|---|---|
| Consultant | gains `project:create` |
| Project manager | gains `organisation:create` (already held `project:edit` and `project:manage_members`) |
| Administrator | gains `project:edit` and `organisation:create` (the override for support) |
| Main consultant engineer (per-project role) | **loses** `project:edit` |

A consultant who starts a project becomes its project manager, so from then on they can look people and organisations up, as every project manager can. Before that they cannot.

## Putting it on the server

There is **no database migration** in this stage. There is one thing that is new and matters:

Removing `project:edit` from the main consultant engineer means the seed has to **delete** a permission link. The API's own database login is deliberately not allowed to delete anything (I tested this: as that kind of login the seed fails with `permission denied for table role_permissions`). So the seed must run as the **migrator** login. `deploy/seed.sh` does exactly that, and the runbook now uses it.

On the server, after you have pushed and pulled:

```bash
cd ~/app/pcpc-backend/deploy
docker compose build api
./seed.sh
docker compose up -d
```

Then make the script executable in git, once, on your computer: `git update-index --chmod=+x deploy/seed.sh`.

## Applying it on a development computer

In `pcpc-backend`:

```bash
git pull
tar -xzf ~/Downloads/pcpc-backend-stage-b.tar.gz
git --no-pager diff --stat | tail -20       # compare with the expected sizes below
pnpm db:seed                                # your local database login may delete, so this just works
pnpm verify && git add src tests docs deploy && git commit -m "feat: consultants start projects, PM-only project setup, organisations"
git update-index --chmod=+x deploy/seed.sh
```

`pnpm verify` should report **37 test files and 303 tests**. You do not need `pnpm db:generate`; if you run it anyway it should say there are no schema changes.

In `pcpc-frontend`:

```bash
tar -xzf ~/Downloads/pcpc-frontend-stage-b.tar.gz
pnpm verify && git add app components lib tests && git commit -m "feat: project setup screens"
```

It should report **30 test files and 211 tests**.

## Expected size of each backend change

| File | Added | Removed |
|---|---:|---:|
| `src/database/seeds/config/permissions.catalog.ts` | 2 | 0 |
| `src/database/seeds/config/role-permissions.config.ts` | 5 | 3 |
| `src/features/authorization/authorization.policy.ts` | 1 | 1 |
| `src/features/organisations/organisations.routes.ts` | 1 | 1 |
| `src/features/organisations/organisations.service.ts` | 7 | 0 |
| `src/features/projects/projects.controller.ts` | 5 | 1 |
| `src/features/projects/projects.repository.ts` | 20 | 0 |
| `src/features/projects/projects.routes.ts` | 2 | 1 |
| `src/features/projects/projects.service.ts` | 42 | 1 |
| `src/features/projects/projects.validation.ts` | 18 | 0 |
| `tests/database/governance.db.test.ts` | 6 | 2 |
| `tests/database/site-operations.db.test.ts` | 6 | 3 |
| `tests/unit/role-permissions-config.test.ts` | 19 | 2 |

New files: `tests/database/project-setup.db.test.ts`, `deploy/seed.sh` and this document.

## Things to know

* Every project manager can see the names of **all** organisations when choosing one. That is how a client entered once appears for everyone.
* Starting a project makes the creator its project manager at once. The screen fetches what the person may do again before sending them to the new project, so the buttons are already there.
* An administrator's override is recorded in the project's history like any other change.

## Not in this stage

| Item | Where |
|---|---|
| Inviting brand-new people from the Team screen, creating accounts as a project manager | Later, if you want it |
| Detaching an organisation from a project, changing a member's role | Not built; end the membership and add them again |
| Closing a project | Wave 5 |
