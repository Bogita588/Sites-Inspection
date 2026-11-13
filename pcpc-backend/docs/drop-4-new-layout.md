# Drop 4: the new layout

**Apply Drop 3 first** (and commit it). This drop has **no database migration**: its backend change is one small endpoint.

## What it delivers

### The first page
| Part | As built |
|---|---|
| Sidebar | **Projects** at the top. At the bottom, the person's **settings**: **Dark mode**, My account, Sign out. The **dark mode button has no function yet**, as agreed. An administrator also sees Administration |
| Project cards | A large area that **scrolls**. Each card shows the project's name, reference and phase, with flags for open inspections and for what is waiting on you. **Show details** adds the location, the status, your role and the planned dates. A search box finds a project by name, reference or place |
| New project | A button on the card area (only for those who may start a project) |
| New site inspection | A button on the card area. It asks **which project**, then opens the inspection and takes you to its SIM page. Everyone on a project, the client included, may open one |
| Schedule | Your **open inspections across all your projects**, each with a flag: **TODAY** with its time (the strongest colour), **Scheduled <date>**, **Was <date>** (still open after its day) or **OPEN** (no date). Chips filter it: All open, Today, Scheduled, No date. Each row opens that inspection's SIM page |
| Waiting on you | Per project, the instructions waiting on **you**: for the contractor, issued ones to act on; for the Clerk of Works, finished work to verify on site; for the project manager, work the Clerk of Works has verified (or finished work directly, when there is no Clerk of Works). Each line goes to Progress > Instructions |

### Inside a project
| Menu item | Holds |
|---|---|
| **Project name** (top) | Opens a list to switch straight to another project's dashboard |
| **Overview** | As before |
| **Site inspection** | **SIMs, Observations, Instructions**. It shows a **flag with the number of open inspections**. Opening a specific inspection keeps this selected |
| **Progress** | **Instructions** (where they are acted on), and **Field reports and time** |
| **Reports** | A place for reports, which come **after the first release** |
| **Docs** | The documents, as before |
| **Team** | As before |
| **All projects** (bottom) | Back to the first page |

On phones and tablets the screens inside a section appear as **tabs across the top**, and the bottom bar carries Overview, Site inspection, Progress and Docs (Reports and Team are under More).

### Writing and acting are in different places
| Where | Who does what |
|---|---|
| **Site inspection > Instructions** | Consultants and the project manager **write, issue, edit and follow up**. Everyone else (contractor, Clerk of Works, client) **only views** |
| **Progress > Instructions** | The contractor **acknowledges, works and submits**; the Clerk of Works **verifies on site**; the project manager **verifies and closes**. The people who wrote them only view them. Drafts are never shown here |

## The backend change

One endpoint, `GET /me/overview`, returns your open inspections across projects and, for each project, your role, the open inspections and what waits on you. It only counts what you may already see (audiences are respected). The main consultant sees every project. **No migration.**

## Applying it on a development computer

Close any dev server first. In `pcpc-backend`:

```bash
git status && git pull
tar -xzf ~/Downloads/pcpc-backend-drop-4.tar.gz
git --no-pager diff --stat | tail -20
pnpm verify && git add src tests docs deploy && git commit -m "feat: first page overview endpoint (schedule and what waits on each person)"
```

`pnpm verify` should report **42 test files and 425 tests**. In `pcpc-frontend`:

```bash
git status && git pull
tar -xzf ~/Downloads/pcpc-frontend-drop-4.tar.gz
rm -rf .next
pnpm verify && git add app components lib tests types && git commit -m "feat: new first page and project menu, Site inspection and Progress, instructions written and acted on in different places"
```

It should report **43 test files and 424 tests**, then build.

## Putting it on the server

Nothing from Drops 1 to 4 is on the server yet. Deploy them **together, once**, using the steps in `docs/drop-2-instructions-and-verification.md` (backup first, then `docker compose build api && ./migrate.sh && ./db-init.sh after && ./seed.sh && docker compose up -d`). This drop adds no migration.

## Ideas I added beyond your description

| Idea | Why |
|---|---|
| **Waiting on you** panel, and the "waiting on you" flag on each card | The most useful question on opening the app is "what needs me?" |
| Chips that **filter the schedule** (All open, Today, Scheduled, No date) | A long list is hard to scan |
| **Overdue** flag ("Was <date>") for an inspection still open after its day | It needs attention, and would otherwise look like any other |
| **Search** across the project cards | Finding one among many |
| A **project switcher** in the menu | Moving between projects without going back to the first page |
| **Section tabs** on phones | The menu cannot list the screens inside a section there |
| A greeting with today's date | Orientation |
| Empty states that say what to do | A new person sees guidance, not a blank area |

## Decisions I made without your opinion

| Decision | Why |
|---|---|
| The schedule lists **open inspections only** (dated or not) | You asked for a summary of open ones, with a flag for those with a date |
| An inspection **scheduled for an earlier day and still open** is flagged "Was <date>", not dropped | It is still open and needs attention |
| **Waiting on you** counts nothing for consultants and the client | Nothing is waiting on them to act; they write and read |
| Where the Clerk of Works exists, the PM is waited on only for work the Clerk of Works has verified | The PM closes after the Clerk of Works |
| The menu item is called **Docs**, and **Meetings is gone** | It is not in your list |
| **Reports** is a placeholder page | You said to work on it after the first release |
| The contractor may still **log observations** in Site inspection (permission unchanged) | You said observations are edited by those with permission |
| Dates and times use the **day-month** style (16 Nov, 14:00) | It matches the rest of the app |

## Known gaps

| Gap | Where |
|---|---|
| **Docs** is the existing documents page: "all files and photos, well structured" (evidence photos gathered by project) is not built | A later increment |
| **Reports** has no content yet | After the first release |
| **Dark mode** has no function | Later |
| The project **Overview** page is unchanged | A later increment |
| There is no Pause or Resume button for instructions | A later increment |
| The main consultant cannot be recorded as present at an inspection | To decide |
| Notifications, Close Project, offline capture, dashboard figures and reports | Later waves |

## Expected size of each backend change

| File | Added | Removed |
|---|---:|---:|
| `src/features/home/home.controller.ts` | 8 | 0 |
| `src/features/home/home.repository.ts` | 60 | 0 |
| `src/features/home/home.routes.ts` | 10 | 0 |
| `src/features/home/home.service.ts` | 56 | 0 |
| `src/features/home/index.ts` | 1 | 0 |
| `src/routes/v1.routes.ts` | 2 | 0 |
| `tests/database/home-overview.db.test.ts` | 112 | 0 |


## Expected size of each frontend change

| File | Added | Removed |
|---|---:|---:|
| `app/(app)/projects/[projectId]/instructions/page.tsx` | 3 | 93 |
| `app/(app)/projects/[projectId]/progress/instructions/page.tsx` | 8 | 0 |
| `app/(app)/projects/[projectId]/reports/page.tsx` | 17 | 0 |
| `app/(app)/projects/page.tsx` | 58 | 63 |
| `components/home/AttentionPanel.tsx` | 44 | 0 |
| `components/home/ProjectCard.tsx` | 63 | 0 |
| `components/home/ProjectsPanel.tsx` | 97 | 0 |
| `components/home/SchedulePanel.tsx` | 90 | 0 |
| `components/inspection/InstructionsScreen.tsx` | 100 | 0 |
| `components/inspection/InstructionsView.tsx` | 32 | 12 |
| `components/shell/AppShell.tsx` | 84 | 21 |
| `components/shell/ProjectSwitcher.tsx` | 68 | 0 |
| `components/shell/SectionTabs.tsx` | 41 | 0 |
| `components/sim/OpenInspectionDialog.tsx` | 23 | 1 |
| `components/ui/Icon.tsx` | 2 | 0 |
| `lib/portal.ts` | 79 | 11 |
| `lib/queries.ts` | 24 | 1 |
| `lib/schedule.ts` | 74 | 0 |
| `tests/app-shell.test.tsx` | 199 | 0 |
| `tests/governance-ui.test.ts` | 1 | 1 |
| `tests/home-panels.test.tsx` | 209 | 0 |
| `tests/inspection-dialogs.test.tsx` | 50 | 0 |
| `tests/instruction-verification.test.tsx` | 74 | 12 |
| `tests/portal.test.ts` | 56 | 23 |
| `tests/schedule.test.ts` | 98 | 0 |
| `tests/section-tabs.test.tsx` | 78 | 0 |
| `types/api.ts` | 34 | 0 |

