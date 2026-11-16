# Author-only edits, and taking back a file

| | |
|---|---|
| **Date** | 14 November 2026 |
| **Status** | Decided by the product owner. Built in Drop 10. |

## Decision
- **Only the person who wrote a record can edit it**, whatever their role (no exception for the project manager or the main consultant): an observation, a draft instruction, and an amendment to an issued instruction. Anyone else records their own observation or issues a follow-up instruction.
- **Only the person who attached a file can remove it**, and only while it has not been handed on: the contractor until the work is submitted (and again after it is sent back), the clerk of works until they verify on site, the project manager until the instruction is closed. Files on an observation follow its inspection (open only), a report or request follows its own lock, and a SIM page follows the open inspection.
- Removal is a **soft delete** using the existing `attachments.deleted_at`: the row and the bytes stay, the removal is audited (`attachment.removed`), the file leaves every list and cannot be downloaded, and its device id is freed so the same photo can be registered again. No migration.

## What waits on a person
`awaitingYou` also counts, for whoever wrote an instruction, a contractor's question that has not been answered. It feeds the badge on the sidebar (Progress for the contractor, clerk of works and project manager; Site inspection for the consultants), and on the Instructions screen itself.
