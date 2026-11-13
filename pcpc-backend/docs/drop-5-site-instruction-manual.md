# Drop 5: the Site Instruction Manual page, and photos that open

**Apply Drop 4 first** (and commit it). This drop has **one small migration**: four new columns.

## Why photos would not open, and what fixed it

| Cause | Fix |
|---|---|
| Photos in entries were small thumbnails with **nothing to press** | A **photo viewer** opens any photo full size, steps through the others on the same record, zooms, and opens the original |
| A photo's link lasts a few minutes, and a page left open **never refreshed it**, so old pages showed broken photos | The viewer asks for a **fresh link every time**, and thumbnails **retry once by themselves**; a failed photo says so and can be tried again with a tap |
| **HEIC** (the iPhone format) was sent unchanged, and Chrome and most browsers **cannot display it** | HEIC photos are **converted to JPEG on the device** where the browser can read them; where it cannot, the photo is offered as **"Photo: open original"**, never as a blank thumbnail |

The viewer is used by the Site Instruction Manual, by the evidence on instructions and by the Observations screen.

## What is new

| Area | As built |
|---|---|
| Name | **"SIM" is now "Site Instruction Manual"** in the menu, headings, buttons, dialogs and messages. Web addresses and code names are unchanged |
| The page of one inspection | **Header card** (purpose, place, stage, who opened it, main actions); **summary tiles** (observations, instructions, paper pages, present); **entries with filters**; and the **paper manual at the bottom** |
| Paper manual | **Take photo** and **Upload pages**. New pages are **numbered for you**, one after the other, and can be changed. **"Who signed it?"** is folded away and optional: name, organisation, role and the date. Pages open full size with their number and signatory, and can be corrected later. Closing the inspection locks the manual |
| Phone | A bar with **Add entry** and **Paper page** stays within thumb reach, above the bottom menu |
| The list of inspections | Each card shows a **cover photo** (the first page of the paper manual) and the number of paper pages |
| Writing an observation | It asks **"What did you see?"** and optional photos. **Location** (filled in from the inspection), **discipline** (one-tap chips) and **who can see it** are folded under one line, **More details**, that already says what they are. **Save and add another** keeps the place for a run of notes |
| Writing an instruction | The type, what to do, the deadline and the BOQ flag are shown. The title, who it is for, the discipline and the audience are folded under More details |

## The database change

| Statement | Count |
|---|---:|
| `ADD COLUMN` (`attachments.signatory_name`, `signatory_organisation`, `signatory_role`, `signed_on`) | 4 |
| Everything else | 0 |

A reference copy is in `docs/drop-5-expected-migration.sql`. Nothing is dropped or changed, so no data is lost.

## Applying it on a development computer

Close any dev server first, and run the backend and the frontend **one after the other**. In `pcpc-backend`:

```bash
git status && git pull
tar -xzf ~/Downloads/pcpc-backend-drop-5.tar.gz
git --no-pager diff --stat | tail -20
pnpm db:generate
```

`db:generate` should not ask any question. Check the new migration file (use its real name):

```bash
f=$(ls drizzle/migrations/*.sql | sort | tail -1); echo "$f"
echo "ADD COLUMN: $(grep -c 'ADD COLUMN' $f)  (expect 4)"
echo "Anything else: $(grep -ciE 'DROP|CREATE|RENAME|ADD CONSTRAINT|ALTER COLUMN' $f)  (expect 0)"
```

If the counts match:

```bash
pnpm db:migrate && pnpm db:seed
pnpm verify && git add src tests docs deploy drizzle && git commit -m "feat: Site Instruction Manual page, paper manual with signatories, cover photos"
```

`pnpm verify` should report **43 test files and 440 tests**. In `pcpc-frontend`:

```bash
git status && git pull
tar -xzf ~/Downloads/pcpc-frontend-drop-5.tar.gz
rm -rf .next
pnpm verify && git add app components lib tests types && git commit -m "feat: Site Instruction Manual page, paper manual, photo viewer, simpler observation form"
```

It should report **47 test files and 515 tests**, then build.

## Putting it on the server

Nothing from Drops 1 to 5 is on the server yet. Deploy them **together, once**, using the steps in `docs/drop-2-instructions-and-verification.md`. This drop adds one migration, which `./migrate.sh` applies with the others.

## Decisions I made without your opinion

| Decision | Why |
|---|---|
| Only the people who **file the manual** (consultants, the project manager, the Clerk of Works) can add or correct pages, and only **while the inspection is open** | It matches the existing rule that closing locks the page |
| The **cover photo** is the first photo by page number | The first page is what people recognise |
| "Acknowledgement" is recorded as the **date signed**, beside the name, organisation and role | The paper shows a signature and a date |
| A PDF page has **no cover photo** | A photo makes a better cover |
| The old **"add other files to this page"** button is gone | Entries keep their own photos. Files already attached still show, and the server still allows them |
| The phone's section tab shows the **full name** and wraps onto two lines | You asked for the rename everywhere |
| The pre-filled **location does not count** as something written | An empty note stays empty |

## Known gaps

| Gap | Where |
|---|---|
| **Editing an observation** after saving has no screen | A later increment |
| **Docs**: all files and photos gathered by project, well structured | A later increment |
| Pause and Resume for instructions, and recording the main consultant as present | Later |
| Notifications, Close Project, offline capture, dashboard figures and reports | Later waves |

## Expected size of each backend change

| File | Added | Removed |
|---|---:|---:|
| `src/database/schema/attachments.ts` | 7 | 1 |
| `src/features/attachments/attachments.controller.ts` | 5 | 1 |
| `src/features/attachments/attachments.repository.ts` | 45 | 0 |
| `src/features/attachments/attachments.routes.ts` | 3 | 1 |
| `src/features/attachments/attachments.service.ts` | 52 | 1 |
| `src/features/attachments/attachments.validation.ts` | 30 | 4 |
| `src/features/attachments/index.ts` | 1 | 1 |
| `src/features/sim/sim.service.ts` | 6 | 3 |
| `src/features/site-visits/site-visits.service.ts` | 3 | 3 |
| `tests/database/sim-paper-pages.db.test.ts` | 168 | 0 |


## Expected size of each frontend change

| File | Added | Removed |
|---|---:|---:|
| `app/(app)/projects/[projectId]/sim/[visitId]/page.tsx` | 28 | 16 |
| `components/inspection/ObservationsView.tsx` | 4 | 3 |
| `components/shell/SectionTabs.tsx` | 2 | 2 |
| `components/sim/CloseInspectionDialog.tsx` | 1 | 1 |
| `components/sim/OpenInspectionDialog.tsx` | 1 | 1 |
| `components/sim/PageDetailsDialog.tsx` | 87 | 0 |
| `components/sim/PaperManual.tsx` | 249 | 0 |
| `components/sim/SimEntries.tsx` | 4 | 27 |
| `components/sim/SimEntryForm.tsx` | 140 | 85 |
| `components/sim/SimIndexView.tsx` | 33 | 20 |
| `components/sim/SimPageView.tsx` | 170 | 125 |
| `components/ui/AttachmentImage.tsx` | 37 | 7 |
| `components/ui/FileGallery.tsx` | 80 | 0 |
| `components/ui/ImageViewer.tsx` | 113 | 0 |
| `lib/image.ts` | 15 | 3 |
| `lib/open-file.ts` | 8 | 0 |
| `lib/paper.ts` | 89 | 0 |
| `lib/portal.ts` | 2 | 2 |
| `lib/queries.ts` | 19 | 0 |
| `lib/sim.ts` | 9 | 3 |
| `tests/app-shell.test.tsx` | 4 | 4 |
| `tests/image-lib.test.ts` | 80 | 0 |
| `tests/image-viewer.test.tsx` | 202 | 0 |
| `tests/inspection-dialogs.test.tsx` | 1 | 1 |
| `tests/paper-lib.test.ts` | 117 | 0 |
| `tests/paper-manual.test.tsx` | 263 | 0 |
| `tests/section-tabs.test.tsx` | 3 | 3 |
| `tests/sim-entry-form.test.tsx` | 175 | 86 |
| `tests/sim-index-view.test.tsx` | 20 | 2 |
| `tests/sim-page-view.test.tsx` | 130 | 67 |
| `tests/sim-rules.test.ts` | 11 | 2 |
| `types/api.ts` | 9 | 1 |

