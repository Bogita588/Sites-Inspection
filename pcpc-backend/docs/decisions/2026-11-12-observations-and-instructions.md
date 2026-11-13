# Product decisions: observations, instructions and inspections

| | |
|---|---|
| **Date** | 12 November 2026 |
| **Provided by** | Charles Ng'ang'a (product owner) |
| **Status** | Decided by the product owner. **Not yet confirmed by PLENG.** |
| **Replaces** | The earlier draft of this record, which listed open questions. They are answered below. |

## 1. Definitions

**Observation.** A general factual note: site conditions, progress markers, weather, deliveries. A neutral logbook of site events (for example "Concrete pour completed for column grid B4"). It does not mandate corrective action and does not assign blame; it simply records reality.

**Instruction.** A formal directive or order issued by the project manager, a consultant or an engineer to the contractor about how work must be executed. It guides construction, resolves design ambiguity, or orders changes on site. It can carry a flag if it affects the Bill of Quantities.

**Instruction types** (one must be chosen when writing an instruction): Defect Rectification; Design Clarification / RFI Response; Design Change / Variation (almost always flags the BOQ); Health, Safety & Environmental (HSE) Compliance; Quality Control & Material Testing; Work Sequence & Coordination; Suspension / Hold Work; Site Logistics & Access; Statutory & Authority Compliance.

**There is no separate Defects page.** The SIM has only observations and instructions. A defect is dealt with by an instruction of type Defect Rectification.

## 2. Decisions

| # | Decision | Built in |
|---|---|---|
| 1 | Observations carry **no category and no BOQ flag** | Drop 1 |
| 2 | Observations are labelled with **where they came from** (discipline, or role), set by the system | Drop 1 |
| 3 | **Everyone on a project** may log observations, **the client included** | Drop 3 (was: everyone except the client) |
| 4 | Observations and instructions are visible to **all parties by default**; "internal" stays for confidential PLENG notes | Drop 1 |
| 5 | **No requesting or approval of visits at all.** This site handles requests, members, transport, food, accommodation and finance. Anyone on the project opens an inspection, **the client included**. | Drop 1, extended in Drop 3 |
| 6 | Emergency is **just a kind of inspection**, like routine, random, stage, follow-up and final. It needs no approval. | Drop 1 |
| 7 | A project can have **many inspections** | Drop 1 |
| 8 | The **project manager closes** an inspection and records who was present | Drop 1 |
| 9 | **One system-wide Main Consultant**: views everything, logs observations, recommends, closes projects. The per-project version is dropped. | Drop 1 |
| 10 | The **Clerk of Works** works for **PLENG** and is the client's eyes on site: they are placed under the **client's organisation on the project**, which gives them the client-side view. They report to the PM and cannot issue instructions | Drop 3 (was: belonged to the client's organisation) |
| 11 | The instruction status "On hold" is renamed **"Paused"**, to avoid confusion with the type "Suspension / Hold Work" | Drop 2 (built) |
| 12 | An instruction has **one type**, fixed once issued (changed only by an amendment with a reason) | Drop 2 (built) |
| 13 | A **due date is required** on an instruction | Drop 2 (built) |
| 14 | **Verification**: the contractor completes the work; the **Clerk of Works verifies on site with evidence, before the due date**; the **PM then verifies** and the instruction is closed. With no Clerk of Works on the project, **the PM verifies directly**. Consultants may **recommend**; nobody else verifies. | Drop 2 (built) |
| 15 | Only consultants (including the PM and the QS) **issue instructions and set the BOQ flag** | Drop 1 / Drop 2 |
| 16 | **Disciplines**: one per person per project, managed by an administrator on an admin page. Current list: Architecture (ARCH), Engineer (civil and structural), Services (plumbing and electrical), QS. A discipline tag **routes** queries and filters; it does not restrict. | Drop 2 (built) |
| 17 | The **client** is read-only; sees the history of the records shared with them, not PLENG's internal activity. Milestones are deferred to a later programme feature. | Drop 2 (built) |
| 18 | A consultant may start a project and become its PM | already built |
| 19 | When a project is set up, the PM adds registered people; anyone not yet registered must be added by the administrator | already built |

## 3. Decisions of 12 November 2026, evening (built in Drop 3)

| # | Decision |
|---|---|
| 20 | A **project's reference is generated** by the system (PRJ-0001...). Nobody types one. |
| 21 | **The administrator can change a project's project manager** (on leave, or has left), with a reason. The previous manager stays on as a consultant. |
| 22 | **There is no "may lead a project" setting** on disciplines. |
| 23 | An instruction's **title is optional** (taken from the first line of the instruction). |
| 24 | **Instructions have no priority.** The deadline is the only measure of urgency. |
| 25 | An instruction is **edited only before the contractor acknowledges it**, by the person who wrote it or the project manager, with a reason, and it shows as edited. **After acknowledgement it is never edited**: a **follow-up instruction**, linked to the first, is issued instead. |
| 26 | The **client** may open an inspection and record observations. They never write instructions. |

## 4. Decisions of 13 November 2026 (the new layout, built in Drop 4)

| # | Decision |
|---|---|
| 27 | The **first page** is a sidebar with **Projects** at the top and the person's **settings** (dark mode, account, sign out) at the bottom; a large scrolling area of **project cards**; and below it a **schedule** and a **waiting on you** list |
| 28 | The card area has **New project** and **New site inspection** buttons. "Show details" expands each card with location, status and the person's role |
| 29 | The **schedule is a summary of the person's open inspections**, each flagged: **TODAY** (strongest), a date when scheduled, "was <date>" when still open after its day, **OPEN** when it has no date |
| 30 | **Dark mode** is a button with **no function** for now |
| 31 | A project's menu is, in order: **project name (with a switcher to other projects), Overview, Site inspection, Progress, Reports, Docs, Team**, and **All projects** at the bottom. There is no Meetings item |
| 32 | **Site inspection** holds the **SIMs, Observations and Instructions**, and carries a flag while an inspection is open. Opening a specific inspection selects it |
| 33 | **Instructions are written and edited in Site inspection** (everyone else only views them there) and **acted on in Progress**: the contractor acknowledges, works and submits; the Clerk of Works verifies on site; the project manager verifies and closes. The people who wrote them only view them in Progress |
| 34 | **Reports** has its place in the menu; its content comes **after the first release** |

## 5. Decisions of 13 November 2026 (the Site Instruction Manual page, built in Drop 5)

| # | Decision |
|---|---|
| 35 | **"SIM" is called "Site Instruction Manual"** wherever people read it |
| 36 | The paper manual goes **at the bottom** of an inspection's page: photographed or uploaded on site |
| 37 | **Who signed a page is kept**: name, organisation, role and the date, all optional |
| 38 | **No OCR** for now: the photos are the source record |
| 39 | An observation should not be a burden to write: it asks **what was seen**, and the location, discipline and audience are folded away and already filled in |
| 40 | **Photos must be openable everywhere** |

## 5a. Decisions after real users saw it (built in Drop 6)

| # | Decision |
|---|---|
| 41 | The **Site Instruction Manual** is one **sheet** of paper, and the **Site Instruction Book** is the larger book that holds every sheet |
| 42 | A sheet's page has five parts: what the sheet is (company, project, date, number, reported by, and an optional checklist of site report, site instructions, site incident); its figures; the observations; the instructions; the paper manual |
| 43 | **Observations and instructions are added with separate buttons** in their own sections, using the **same dialogs** as on the Observations and Instructions pages. From a sheet the inspection is fixed; elsewhere it is left open to choose |
| 44 | **Only the consultants and the clerk of works add and edit** observations and instructions. Everyone else views |
| 45 | **Edits are allowed and marked** (Edited, or Edited ×n). An instruction cannot be edited after the contractor acknowledges it: a follow-up is issued instead. A draft is edited directly |
| 46 | **Reported by** is whoever issued the instructions on the sheet, or whoever opened the inspection when there are none |
| 47 | **BOQ and financial impact are removed from the system**, including the BOQ document category and the variation and valuation document categories: variations are settled before instructions are given |
| 48 | **There is no audience to choose**: everything in the book is read by every party, all the time. Drafts remain private to those who write them |
| 49 | The paper manual input is unchanged: several pages, optional signatory |

## 6. Decisions made while building Drop 2 (not yet confirmed by the product owner)

| Decision | Reason |
|---|---|
| Consultants do not recommend inside the app | The PM consults them outside the platform |
| The Clerk of Works must attach their own evidence before verifying | Their check is distinct from the contractor's proof |
| The PM may close without the Clerk of Works, but only with a reason, if the project has one | Keeps a record when someone is away |
| Old instructions may have no type | So they keep working |
| "May be PM" is enforced when someone is added as PM | It is the only place a PM is chosen |

## 7. Still open

| Question | Today |
|---|---|
| Should the Clerk of Works see the contractor's reports before the PM publishes them? | No (they are client-side) |
| How does a contractor report a problem they found, now that defects are gone? | By logging an observation. A fuller reporting design comes later. |
| Which disciplines may be a project manager? | All, until the administrator changes it |
