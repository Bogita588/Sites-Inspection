# Management view across projects (oversight)

| | |
|---|---|
| **Date** | 14 November 2026 |
| **Status** | Decided by the product owner. Built in Drop 12. |

## Decision
- A read-only `GET /oversight/summary?month=YYYY-MM` answers four questions: what is **overdue**, how fast each **contractor responds**, where **verification** is waiting, and how each **project did** in the month (issued, closed, sent back, open, with the month before beside it).
- **Nothing new is stored.** Every figure is worked out from `instructions` and the audit trail, which already records when each step happened. No new tables, no migration, no new packages. Overdue stays computed (Rule 1).
- A new permission, `oversight:view`, goes to the **main consultant** (every project) and the **project manager** (only the projects where they hold the role). Nobody else: not the CoW, contractor, client, consultants or the administrator. Run `pnpm db:seed` (on the server `deploy/seed.sh`) to grant it.
- A contractor is the organisation an instruction is assigned to; work with none appears under "Unassigned".
- Times are plain elapsed time (weekends included), months are calendar months in UTC, and the middle value (median) is shown rather than the average. Individual people are not ranked.
- The screen is `/oversight`, linked as "Management" in the menu for those who hold the permission.

## Not included
Exports, scheduled emails, working-day arithmetic, charts and saved filters. Add them when users ask.
