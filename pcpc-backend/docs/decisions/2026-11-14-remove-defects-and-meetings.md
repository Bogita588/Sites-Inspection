# Removing the defects and meetings features

| | |
|---|---|
| **Date** | 14 November 2026 |
| **Status** | Decided by the product owner. |

## Decision
The `defects` and `meetings` features had a backend but no screen, and defects are already handled as an instruction of type Defect Rectification (see 2026-11-12-observations-and-instructions.md). Both are removed from the MVP: their code, routes, permissions (`defect:*`, `meeting:*`), the `DEF` and `MTG` reference counters, the `defect` attachment type, and the tables `defects`, `defect_instruction_links`, `meetings`, `meeting_attendees`, `meeting_items`.

## Deviation from Engineering Rule 3 ("never hard-delete business records")
The tables are dropped, not kept. This is safe only because they were never reachable from the app, and migration 0015 **refuses to run** (and rolls back) if any of them, or any `defect` attachment, holds data. Audit history is untouched. If meetings return later, they come back as a new, requested feature with a screen.
