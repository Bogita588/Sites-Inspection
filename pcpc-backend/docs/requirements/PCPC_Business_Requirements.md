# PLENG CONSTRUCTION PROJECT CONTROL (PCPC)
## BUSINESS LOGIC AND FUNCTIONAL REQUIREMENTS SPECIFICATION

**Organisation:** PLENG Limited Company  
**Product:** Pleng Construction Project Control (PCPC)  
**Document:** Business Logic and Functional Requirements  
**Version:** Draft 2.0 — Recommended Business Baseline  
**Date:** 6 November 2026  
**Status:** Proposed for PLENG Review and Approval  
**Application Type:** Standalone Progressive Web Application (PWA) with a separate backend API

---

# 1. PURPOSE OF THIS DOCUMENT

This document defines the proposed business logic and functional requirements for PCPC.

It consolidates the operational information provided about PLENG, the requirements established during discovery, and recommendations for the remaining project management workflows.

The purpose is to establish what the system must do before developers design the backend, database, API endpoints and frontend functionality.

The document distinguishes three categories:

| Classification | Meaning |
|---|---|
| Established requirement | Information or a business rule already provided or confirmed during requirements discovery. |
| Recommended rule | A proposed approach intended to make the system consistent, accountable and practical. |
| Pending approval | A decision that PLENG management or the relevant professional authority must confirm. |

Recommended rules should be treated as the proposed baseline, not as existing PLENG policy until approved.

# 2. PRODUCT OVERVIEW

PCPC is a construction project control and monitoring platform for PLENG Limited Company.

PLENG is an engineering consultancy with professionals from multiple disciplines working together to supervise and coordinate construction projects.

The system will provide a shared environment for:

- Project administration.
- Site visit management.
- Site Instruction Manual digitisation.
- Instruction management.
- Defect management.
- Construction progress monitoring.
- Contractor coordination.
- Contract and BOQ management.
- Variation management.
- Valuations and payment monitoring.
- Meeting management.
- Document management.
- Project reporting.
- Project completion and handover.
- Cross-project management oversight.

PCPC's primary operational focus is the construction implementation phase.

However, approved design, tendering, contract and BOQ information must be available because it governs implementation.

## 2.1 Main product objective

Provide one traceable source of project information through which authorised participants can monitor construction, communicate decisions, manage corrective actions, assess changes and report project performance.

## 2.2 Core operating principle

Every important project activity should be connected to its relevant project, responsible person, supporting documents and resulting actions.

For example:

A site visit may produce an observation. The observation may become a defect. A consultant may issue an instruction to correct it. The contractor responds and submits evidence. The CoW follows up. The relevant consultant verifies the work. If the work affects cost or programme, those impacts are assessed and linked to the original instruction.

The system should preserve this complete chain of events.

# 3. PROJECT ORGANISATION AND STAKEHOLDERS

## 3.1 PLENG professional team

PLENG's multidisciplinary structure includes:

| Role | Primary business responsibility |
|---|---|
| Project Manager | Project coordination, client communication, programme and overall project administration. |
| Architect | Architectural design, drawings, specifications and architectural inspections. |
| Civil/Structural Engineer | Civil and structural design, technical inspections and engineering instructions. |
| Services Engineer | Mechanical, electrical and plumbing systems, inspections and technical coordination. |
| Quantity Surveyor | BOQ, contract costs, valuations, financial assessments and variations. |
| Main Consultant Engineer | Overall technical oversight and cross-disciplinary coordination. |
| ICT | System administration, user support, technical monitoring and integrations. |

The system must support employees working on several projects simultaneously.

## 3.2 External stakeholders

**Client**

The organisation commissioning and funding the project.

**Contractor**

The organisation responsible for executing the construction works.

**Clerk of Works**

The client-side representative who monitors site activities, follows up defects and instructions and reports to the consultants.

## 3.3 Project assignment

A user may:

- Belong to PLENG.
- Be assigned to several projects.
- Have different responsibilities on different projects.
- Participate in some site visits but not others.
- Be responsible for particular records or actions.

Project membership and site visit attendance must therefore be recorded separately.

# 4. PROJECT LIFECYCLE AND PROJECT WORKSPACE

PLENG projects generally pass through five phases:

1. Scoping.
2. Design.
3. Tendering.
4. Implementation.
5. Completion.

PCPC should maintain the project lifecycle phase even though its main focus is implementation.

## 4.1 Recommended project workspace

Each project should have one central workspace containing:

1. Project overview.
2. Project team and stakeholders.
3. Project details and contract information.
4. Site visits.
5. Site Instruction Manual records.
6. Instructions.
7. Defects.
8. Construction progress.
9. Programme and milestones.
10. Drawings and specifications.
11. BOQ and contract records.
12. Variations.
13. Valuations and payments.
14. Meetings and decisions.
15. Contractor submissions.
16. CoW reports.
17. Documents and evidence.
18. Project reports.
19. Activity history.
20. Completion and handover records.

The workspace should be the central source of project context.

# 5. SITE VISIT MANAGEMENT

## 5.1 Purpose

Site visits are formal project activities through which consultants and other authorised participants inspect construction work.

One visit can involve multiple participants and disciplines.

It should be represented as one event rather than separate unrelated visits for each discipline.

## 5.2 Site visit types

The system should support:

- Scheduled visits.
- Routine visits.
- Random visits.
- Emergency visits.
- Contractor-requested visits.
- CoW-requested visits.
- Construction-stage inspections.
- Follow-up visits.
- Final inspections.

## 5.3 Site visit workflow

Recommended workflow:

1. A visit is proposed or requested.
2. The reason, project, location and construction activity are recorded.
3. The authorised PLENG personnel review the request.
4. The appropriate approval is recorded.
5. Participants are selected.
6. The visit is scheduled.
7. Participants attend and their attendance is recorded.
8. The inspection is conducted.
9. Observations, instructions and defects are recorded.
10. Supporting photographs and documents are attached.
11. Follow-up actions are assigned.
12. The visit is completed and retained in project history.

## 5.4 Site visit approval

Established requirement:

PLENG consultants in the office determine who should attend. The Main Consultant Engineer may deny a proposed visit.

Recommendation:

- The PM should coordinate the project-related visit request.
- The Main Consultant Engineer should exercise the applicable technical approval authority.
- Emergency visits should have a defined expedited process.
- The system should record the person approving, rejecting or changing a visit.

The precise approval matrix requires PLENG confirmation.

## 5.5 Site visit record

Each visit should capture:

- Project.
- Unique visit reference.
- Date and time.
- Site location.
- Visit type.
- Purpose.
- Construction stage.
- Requested by.
- Approved by.
- Assigned participants.
- Actual attendance.
- Organisations represented.
- Disciplines represented.
- Observations.
- Instructions.
- Defects.
- Photographs and documents.
- Follow-up requirements.

## 5.6 Existing site visit application

The existing site visit application and its allowance/payment workflow must be investigated before PCPC attempts to replace or duplicate it.

Recommendation:

Initially preserve the existing application and define a controlled integration or import approach.

The system of record for visit applications and allowances remains a pending decision.

# 6. SITE INSTRUCTION MANUAL (SIM)

## 6.1 Purpose

The Site Instruction Manual is a formal physical record used by PLENG to document construction inspection matters and consultant instructions.

It is primarily connected to site visits and provides a formal communication and accountability mechanism.

## 6.2 Digital requirements

PCPC should allow users to:

- Photograph or scan SIM pages.
- Upload the original pages.
- Link pages to a project.
- Link pages to site visits.
- Record page numbers.
- Identify signatories.
- Record signatory organisations and roles.
- Record dates and acknowledgement information.
- Link individual instructions to the relevant SIM page.

The physical manual remains an important source record.

## 6.3 OCR and AI extraction

Recommended process:

1. Upload the original SIM image.
2. Run OCR or handwriting recognition.
3. Generate an extracted text draft.
4. Generate a structured instruction draft where possible.
5. Allow a consultant to review and correct the extraction.
6. Confirm the instruction.
7. Save the confirmed record.

Three versions must be preserved:

- Original image.
- Extracted text.
- Human-confirmed structured record.

AI must not independently issue or approve engineering instructions.

Technical wording, measurements, reinforcement details and drawing references must remain subject to human review.

# 7. INSTRUCTION MANAGEMENT

## 7.1 Purpose

Instructions are formal directions issued by authorised consultants to the contractor.

They may concern construction methods, technical specifications, corrective work, documents, testing or other construction requirements.

## 7.2 Instruction responsibilities

| Participant | Responsibility |
|---|---|
| Issuing consultant | Creates and issues the instruction. |
| Issuing consultant | Assigns priority and deadline. |
| Contractor | Acknowledges, responds and performs assigned actions. |
| CoW | Primary follow-up person. |
| Relevant consultant | Provides technical clarification and verifies significant work. |
| QS | Assesses financial implications. |
| PM | Assesses programme and coordinates project-level impacts. |
| Main Consultant Engineer | Provides overall technical oversight. |

## 7.3 Instruction workflow

Recommended workflow:

1. Consultant drafts the instruction.
2. Consultant records its technical requirements.
3. Consultant assigns priority and deadline.
4. Relevant contractor organisation/team is assigned.
5. Consultant issues the instruction.
6. Contractor receives and acknowledges it.
7. Contractor responds or requests clarification where necessary.
8. Contractor carries out the required work.
9. CoW follows up.
10. Contractor submits completion information and evidence.
11. CoW or relevant consultant verifies the work.
12. The instruction is closed, rejected for further action, reopened or escalated.

## 7.4 Recommended statuses

Main statuses:

- Draft.
- Issued.
- Acknowledged.
- In Progress.
- Submitted for Verification.
- Completed.

Exceptional statuses:

- On Hold.
- Withdrawn.
- Superseded.
- Reopened.

Overdue should be a separate condition rather than a main status.

The final status transitions require approval.

## 7.5 Contractor permissions

Contractors should:

- View all instructions for their project.
- Act on instructions assigned to their organisation or team.
- Acknowledge instructions.
- Respond.
- Request clarification.
- Flag potential impacts.
- Submit evidence.
- Report completion.

Contractors must not change the original consultant-issued instruction.

## 7.6 Verification

Submission of evidence does not mean the instruction is complete.

Recommendation:

- CoW may verify routine corrective work within their delegated authority.
- Technical and significant instructions require the relevant consultant.
- Rejected verification returns the instruction to an active follow-up state.
- Reopening must preserve previous completion history.

## 7.7 Instruction history

All authorised project participants should be able to view the relevant instruction history.

This includes:

- Original issue.
- Amendments.
- Acknowledgements.
- Contractor responses.
- Clarifications.
- Deadline and priority changes.
- Follow-up reports.
- Evidence.
- Verification decisions.
- Impact assessments.
- Reopening and closure.

Confidential internal assessments remain permission-controlled.

# 8. DEFECT MANAGEMENT

## 8.1 Purpose

The defect module manages non-conforming or unsatisfactory construction work that requires correction, investigation or formal acceptance.

Defects must be separate records from instructions.

A defect describes the problem. An instruction may specify what the contractor must do to address it.

## 8.2 Defect sources

Recommended sources:

- Consultant site inspection.
- CoW inspection.
- Contractor self-identification.
- Testing and commissioning.
- Material inspection.
- Document review.
- Client feedback.
- Final inspection.

Whether every source may directly create an official defect requires approval.

## 8.3 Defect record

A defect should capture:

- Unique defect reference.
- Project.
- Location or construction element.
- Description.
- Date identified.
- Identified by.
- Discipline.
- Construction stage.
- Priority or severity.
- Photographs and supporting documents.
- Responsible contractor organisation/team.
- Assigned follow-up person.
- Deadline.
- Related site visit.
- Related instruction.
- Verification requirements.

## 8.4 Recommended defect workflow

1. Defect identified.
2. Defect recorded.
3. Relevant consultant or authorised reviewer reviews it.
4. Defect is classified and prioritised.
5. Contractor responsibility is assigned.
6. Contractor is notified.
7. Contractor responds and carries out corrective work.
8. Contractor submits evidence.
9. CoW follows up.
10. Relevant professional verifies the correction where required.
11. Defect is closed or returned for further correction.

## 8.5 Recommended defect statuses

- Draft.
- Open.
- Assigned.
- In Progress.
- Submitted for Verification.
- Rejected / Further Action Required.
- Closed.
- On Hold.
- Reopened.

Overdue should be a separate condition.

## 8.6 Defect and instruction relationship

Recommended relationship:

- One defect may have one or more related instructions.
- One instruction may address multiple defects.
- A defect may exist without a formal instruction.
- A defect should not automatically create an instruction unless PLENG approves that rule.
- Closing an instruction should not automatically close every linked defect.
- Closing a defect should not automatically close an instruction.

Each record should have its own lifecycle and verification.

# 9. CONSTRUCTION PROGRESS MANAGEMENT

## 9.1 Purpose

PCPC should help PLENG establish what construction work has been completed, what remains, and whether the project is progressing according to the approved programme.

Progress monitoring should not rely only on a manually entered overall percentage.

## 9.2 Recommended progress structure

Progress should be tracked at three levels:

**Project level**

Overall project progress.

**Work package level**

Progress for major activities, such as:

- Substructure.
- Superstructure.
- Roofing.
- Finishes.
- Plumbing.
- Electrical installations.
- External works.

**Activity level**

Progress of individual construction activities or measurable work items.

The structure should be adaptable to each project's approved programme and BOQ.

## 9.3 Progress information

Each progress update should capture:

- Project.
- Reporting period.
- Work package or activity.
- Planned progress.
- Actual progress.
- Physical quantity completed where applicable.
- Reporting person.
- Date reported.
- Supporting photographs.
- Related site visits.
- Delays and constraints.
- Comments.
- Verification or review status.

## 9.4 Progress workflow

Recommended workflow:

1. Contractor submits a progress update.
2. CoW reviews site evidence and reported work.
3. Relevant consultants review technical progress where necessary.
4. PM reviews overall progress.
5. Accepted information updates project progress reporting.
6. Discrepancies are recorded and followed up.

Contractor-reported progress should be distinguishable from consultant-verified progress.

## 9.5 Programme management

The system should support:

- Project milestones.
- Planned start and finish dates.
- Actual start and finish dates.
- Activity dependencies.
- Delayed activities.
- Programme revisions.
- Reasons for delay.
- Recovery actions.
- Forecast completion dates.

Recommendation:

Preserve the original approved programme as a baseline. Revised programmes should be versioned rather than silently replacing the original.

## 9.6 Progress and payment distinction

Physical progress and certified payment progress must remain separate.

A reported completed activity does not automatically mean it has been measured, certified or paid.

# 10. CONTRACT MANAGEMENT

## 10.1 Purpose

The contract module should provide a central record of the contractual arrangement governing construction.

## 10.2 Contract information

Recommended fields:

- Project.
- Contract reference.
- Client.
- Contractor.
- Contract date.
- Commencement date.
- Original completion date.
- Contract duration.
- Original contract sum.
- Contract type.
- Retention provisions.
- Advance payment provisions.
- Payment terms.
- Defects liability provisions.
- Relevant contract documents.
- Approved amendments.

The exact fields depend on the contract forms used by PLENG.

## 10.3 Contract records

The system should maintain:

- Original signed contract.
- Contract schedules.
- Contract conditions.
- Approved amendments.
- Extensions of time.
- Relevant certificates.
- Contract correspondence.

## 10.4 Contract change control

The original contract must remain preserved.

Changes should be recorded through controlled amendment or variation records, with:

- Reason.
- Supporting documents.
- Assessment.
- Approval.
- Effective date.
- Financial implications.
- Programme implications.

The system must not silently overwrite the original contract sum or completion date.

# 11. BILL OF QUANTITIES (BOQ) MANAGEMENT

## 11.1 Purpose

The BOQ provides the structured quantities, descriptions, units and rates used to define and value construction work.

PCPC should provide a project BOQ register that can be linked to progress, instructions, variations and valuations.

## 11.2 BOQ information

Recommended fields:

- BOQ section.
- Item reference.
- Description.
- Unit.
- Original quantity.
- Contract rate.
- Original amount.
- Related work package.
- Relevant drawing or specification.
- Current approved quantity.
- Variation reference where applicable.

## 11.3 BOQ workflow

1. Upload or enter the tender/contract BOQ.
2. Review and validate BOQ items.
3. Associate items with relevant work packages.
4. Link relevant site instructions and design changes.
5. Record proposed quantity or rate changes.
6. Assess changes through the variation process.
7. Maintain original and revised approved values.
8. Make relevant BOQ information available to valuation processes.

## 11.4 BOQ control

Recommendation:

The original BOQ should be immutable as the tender/contract baseline.

Approved changes should be recorded as controlled revisions or variation adjustments.

A contractor's proposed quantity change must not automatically update the approved BOQ.

# 12. VARIATION MANAGEMENT

## 12.1 Purpose

The variation module manages proposed changes to the original contract scope, quantities, specifications, cost or programme.

A site instruction, contractor claim and approved variation are separate records.

## 12.2 Variation sources

Potential sources include:

- Design revisions.
- Site conditions.
- Consultant instructions.
- Client requests.
- Material substitutions.
- Quantity changes.
- Scope changes.
- Unforeseen construction circumstances.

## 12.3 Variation workflow

Recommended workflow:

1. Potential change is identified.
2. Affected instruction, design or project record is linked.
3. Potential cost/time/design impact is flagged.
4. Relevant professionals are notified.
5. Technical assessment is carried out.
6. QS prepares cost assessment.
7. PM assesses programme implications.
8. Revised drawings, specifications or BOQ are prepared where required.
9. Variation proposal is prepared.
10. Required approvals are obtained.
11. Approved variation is recorded.
12. Contract and BOQ values are updated through controlled revisions.
13. The variation is monitored during implementation.

## 12.4 Recommended variation statuses

- Draft.
- Submitted.
- Under Technical Review.
- Under Cost Assessment.
- Under Client/Contractual Approval.
- Approved.
- Rejected.
- Withdrawn.
- Implemented.

The final approval stages must follow PLENG's contract and client arrangements.

## 12.5 Approval authority

Recommendation:

- Consultants assess technical acceptability.
- QS assesses financial implications.
- PM coordinates the process and client communication.
- Main Consultant Engineer provides overall technical coordination where required.
- Client or another authorised contractual party approves where the contract requires it.

No system user should be assumed to have contractual approval authority merely because they can assess or recommend a variation.

## 12.6 Important rule

An instruction must not automatically:

- Increase the contract sum.
- Change the BOQ.
- Extend the completion date.
- Authorise additional payment.

Those outcomes require the applicable assessment and approval process.

# 13. VALUATIONS AND PAYMENT MANAGEMENT

## 13.1 Purpose

PCPC should support the recording, review and tracking of contractor valuations and payment certificates.

The system should provide financial visibility while respecting the actual contractual certification and payment authority.

## 13.2 Recommended valuation information

- Project.
- Contractor.
- Valuation reference.
- Valuation period.
- Submission date.
- Work measured.
- BOQ items.
- Gross value.
- Approved variations.
- Previous certified amounts.
- Retention.
- Advance payment recovery.
- Other contractual deductions.
- Net amount.
- Supporting documents.
- QS assessment.
- Certification status.
- Payment status.

The precise calculation rules must follow the relevant contract.

## 13.3 Valuation workflow

1. Contractor submits a valuation/application.
2. Submission is recorded.
3. QS reviews quantities, rates and supporting information.
4. Relevant consultants confirm technical or physical work information where necessary.
5. QS prepares the valuation recommendation or certificate.
6. Required authorised personnel review and certify.
7. PM or other authorised party coordinates submission to the client.
8. Payment status is updated when reliable payment confirmation is received.
9. The valuation remains available in project financial history.

## 13.4 Recommended valuation statuses

- Draft.
- Submitted.
- Under Review.
- Clarification Required.
- Assessed.
- Recommended for Certification.
- Certified.
- Rejected.
- Paid.
- Partially Paid.

A certified amount must not automatically be recorded as paid.

## 13.5 Payment tracking

PCPC should distinguish:

- Contractor application.
- QS assessment.
- Certified amount.
- Amount submitted to client.
- Amount approved for payment.
- Amount actually paid.
- Outstanding balance.

The system should not assume that PLENG itself makes the payment unless that is part of its contractual arrangement.

# 14. MEETING MANAGEMENT

## 14.1 Purpose

Meetings provide a formal mechanism for discussing project matters, making decisions and assigning actions.

## 14.2 Meeting types

Recommended categories:

- Site meetings.
- Progress meetings.
- Technical coordination meetings.
- Client meetings.
- Contractor meetings.
- Design review meetings.
- Handover meetings.

## 14.3 Meeting record

Each meeting should capture:

- Project.
- Meeting reference.
- Meeting type.
- Date and location.
- Chairperson.
- Participants.
- Agenda.
- Minutes.
- Decisions.
- Action items.
- Responsible persons.
- Deadlines.
- Supporting documents.

## 14.4 Meeting workflow

1. Meeting is scheduled.
2. Participants are invited.
3. Agenda is prepared.
4. Meeting takes place.
5. Minutes are drafted.
6. Decisions and action items are recorded.
7. Relevant participants receive the minutes.
8. Actions are followed up.
9. Outstanding actions are reported at subsequent meetings.

## 14.5 Important distinction

A meeting decision should not automatically become a formal consultant instruction or approved variation.

Where a decision requires formal action, it should be linked to the appropriate instruction, variation or other project record.

# 15. DOCUMENT MANAGEMENT

## 15.1 Purpose

PCPC should maintain a central document register for project information.

## 15.2 Document categories

- Architectural drawings.
- Structural drawings.
- Services drawings.
- Specifications.
- BOQs.
- Contracts.
- Tender documents.
- Site visit photographs.
- SIM scans.
- Test certificates.
- Laboratory reports.
- Contractor submissions.
- CoW reports.
- Meeting minutes.
- Variation documents.
- Valuation documents.
- Completion documents.

## 15.3 Document control

Recommended capabilities:

- Document reference.
- Title.
- Category.
- Project.
- Discipline.
- Revision/version.
- Upload date.
- Uploaded by.
- Approval status.
- Effective date.
- Related records.
- Access permissions.

## 15.4 Document revision rule

Approved and superseded drawings should remain accessible as historical records.

The system should clearly identify the current approved revision.

A new drawing upload must not silently replace the historical record.

# 16. PROJECT COMPLETION AND HANDOVER

## 16.1 Purpose

The completion module should manage the transition from active construction to practical completion, outstanding works, final completion and handover.

The exact contractual terminology and process must be aligned with the contract used for each project.

## 16.2 Recommended completion stages

1. Contractor requests final inspection or completion assessment.
2. PLENG reviews the request.
3. Final inspection is conducted.
4. Outstanding defects and incomplete works are recorded.
5. Corrective actions are assigned.
6. Contractor completes outstanding work.
7. Evidence is submitted.
8. Relevant professionals verify completion.
9. Required completion documentation is reviewed.
10. Relevant authorised parties issue or record the applicable completion certification.
11. Handover documentation is recorded.
12. The project moves into the appropriate post-completion or defects liability phase.

## 16.3 Completion records

Recommended records include:

- Final inspection report.
- Outstanding works list.
- Final defect register.
- Completion certificates.
- As-built drawings.
- Test and commissioning certificates.
- Operation and maintenance manuals.
- Handover documents.
- Relevant warranties and guarantees.
- Final account information.
- Client handover acknowledgement.

## 16.4 Completion control

A project should not be marked complete merely because construction progress reaches 100%.

Completion must follow the applicable inspection, verification, contractual and handover requirements.

# 17. NOTIFICATIONS AND ESCALATION

PCPC should provide role-based notifications.

## 17.1 Recommended notification mapping

| Event | Recipients |
|---|---|
| New instruction | Contractor and CoW |
| Instruction assignment | Responsible parties and coordinator |
| Clarification request | Issuing consultant |
| Evidence submission | CoW and relevant consultant |
| Evidence rejection | Contractor and CoW |
| Approaching deadline | Contractor and CoW |
| Overdue instruction | CoW, PM and issuing consultant |
| Potential cost impact | QS and PM |
| Potential design impact | Relevant design professional |
| Critical technical issue | Relevant consultant and Main Consultant Engineer |
| Cross-disciplinary issue | Relevant consultants and Main Consultant Engineer |
| Contractor progress submission | CoW and PM |
| Variation submission | Relevant consultants, QS and PM |
| Valuation submission | QS and relevant reviewers |
| System or integration failure | ICT |

## 17.2 Notification channels

Recommended initial channels:

- In-app notifications.
- Email notifications.

SMS and WhatsApp may be considered later.

PCPC should remain the authoritative location for official project records and decisions.

## 17.3 Escalation rules

Recommendation:

- Deadlines and priorities determine reminders.
- Critical matters trigger immediate escalation.
- Overdue matters escalate to responsible project personnel.
- Repeated non-response should be escalated according to a configurable policy.
- Every escalation should be recorded.

The actual reminder periods and escalation thresholds require approval.

# 18. USER PORTALS AND PERMISSIONS

## 18.1 Consultant Portal

Architects, engineers, services engineers and QS professionals should share a common Consultant Portal.

They should see relevant information across disciplines for projects to which they are assigned.

Discipline flags should control assignment, filtering, notification routing and professional responsibility rather than unnecessarily hiding project information.

## 18.2 Main Consultant Engineer

The Main Consultant Engineer uses the shared Consultant Portal with additional cross-disciplinary oversight and critical technical coordination permissions.

## 18.3 CoW Portal

The CoW should access assigned projects, site visits, follow-up matters, defects, contractor submissions, evidence and progress reporting.

## 18.4 Contractor Portal

The contractor should access its project information, all project instructions and its assigned actions, submissions, evidence and progress reporting.

It must not modify original consultant-issued records.

## 18.5 Client Portal

The client receives PM-approved summary information.

The client should not automatically see confidential technical or internal PLENG records.

## 18.6 ICT Administration

ICT manages technical system administration, user support, monitoring and integrations.

Technical administration does not confer engineering approval authority.

## 18.7 Recommended permission matrix

Legend:

- **V:** View.
- **C:** Create.
- **E:** Edit own or permitted records.
- **I:** Issue.
- **A:** Approve.
- **R:** Review or verify.
- **M:** Manage or administer.
- **L:** Limited or shared information only.
- **—:** No default permission.

| Record / Action | Consultant | Main Consultant Engineer | PM | CoW | Contractor | Client | ICT |
|---|---|---|---|---|---|---|---|
| Project information | V/E | V/E | V/E | V/L | V/L | V/L | M |
| Site visit request | C/V | V/A* | C/V | C* | C* | L | — |
| Site visit record | C/E | V/E | V/E | C/E | V/L | V/L | — |
| SIM upload | C/E | V/E | V/E | C/E* | V/L | V/L | — |
| Consultant instruction | C/I* | V/I* | V/L | V | V/L | V/L | — |
| Contractor response | V | V | V | V | C/E | L | — |
| Defect record | C/E* | V/E | V/E | C/E* | C* | L | — |
| Defect verification | R* | R* | V | R* | — | — | — |
| Progress submission | V/R | V | V/R | C/R | C | L | — |
| Contract and BOQ | V/R | V | V/R | L | V/L | L | — |
| Variation assessment | R* | R* | R* | V/L | C* | A* | — |
| Valuation assessment | R* | V | V/R | L | C | L | — |
| Meeting minutes | C/E | V/E | C/E | V | V/L | V/L | — |
| Project documents | V/E* | V/E* | V/E | C/E* | C/E* | V/L | M* |
| Completion verification | R* | R* | A* | R* | C | L | — |
| Cross-project dashboard | V | V | V | — | — | — | M* |
| User administration | — | — | — | — | — | — | M |

*The matrix is a recommended starting point, not an approved permission schedule. Asterisks indicate actions that need a formal authority decision. PM approval should not automatically imply technical approval; similarly, Main Consultant Engineer oversight should not automatically imply contractual approval.*

## 18.8 Permission principles

1. Permissions should be assigned by role and project membership.
2. A user may hold more than one role.
3. Professional authority should be distinct from general system access.
4. Viewing information should not imply permission to edit it.
5. Contractors must not edit consultant-issued instructions.
6. Client visibility should be controlled by the PM.
7. ICT should not receive engineering decision-making authority through system administration.
8. Sensitive internal records should have additional access controls.

# 19. PLENG CROSS-PROJECT DASHBOARD

The PLENG-wide dashboard should be available inside employee portals.

It should be informational and primarily read-only.

Recommended information:

- Active projects.
- Project lifecycle phase.
- Construction progress.
- Upcoming site visits.
- Outstanding instructions.
- Overdue instructions.
- Critical defects.
- Delayed projects.
- Major variations.
- Projects approaching completion.
- Consultant workload.
- Major issues requiring management attention.

Selecting a project should open its workspace, subject to the user's permissions.

The existing PLENG workflow application should be investigated before duplicating its business logic.

# 20. REPORTING

PCPC should support both scheduled and on-demand reports.

Recommended formats:

- PDF.
- Excel.

Reports should support filters for:

- Project.
- Date range.
- Discipline.
- Contractor.
- Consultant.
- CoW.
- Site visit.
- Construction stage.
- Instruction status.
- Defect status.
- Priority.
- Design, cost and time impact.

Recommended standard reports:

1. Site Visit Report.
2. Site Instruction Register.
3. Outstanding Instructions Report.
4. Overdue Instructions Report.
5. Defects Register.
6. CoW Progress Report.
7. Contractor Performance Report.
8. Design Change Report.
9. Variation Report.
10. Project Progress Report.
11. Valuation Report.
12. Payment Status Report.
13. Completion Report.
14. Cross-Project Management Report.

Reports should reflect actual records, preserve historical information and respect user permissions.

# 21. AUDIT TRAIL AND ACCOUNTABILITY

Every important business action should be traceable.

The system should record:

- User responsible.
- Action performed.
- Date and time.
- Record affected.
- Previous value where applicable.
- New value where applicable.
- Reason for important changes.
- Relevant supporting evidence.

Important records should retain historical versions.

Examples include:

- Consultant instructions.
- Drawings.
- Contract amendments.
- BOQ revisions.
- Variation assessments.
- Completion records.
- Verification decisions.

Audit history must not be silently overwritten by ordinary record editing.

# 22. INTEGRATION AND EXTERNAL SYSTEMS

PLENG already operates a separate site visit application and has another workflow application intended to support cross-project information.

Before integration, the business and technical capabilities of those applications should be investigated.

Recommended integration principles:

1. Identify the authoritative system for each type of information.
2. Avoid duplicating existing workflows without justification.
3. Define which records PCPC owns.
4. Define which records are imported or synchronised.
5. Preserve external reference identifiers.
6. Record synchronisation failures.
7. Ensure duplicate records are not created through repeated imports.
8. Preserve the original source of imported information.

The integration strategy is a pending business and technical decision.

# 23. RECOMMENDED END-TO-END BUSINESS WORKFLOWS

The following workflows demonstrate how the modules should work together.

## 23.1 Site inspection to defect closure

1. Consultant schedules or attends a site visit.
2. Consultant records an observation.
3. Observation is assessed.
4. If it represents non-conforming work, a defect is recorded.
5. Relevant contractor is assigned.
6. Contractor responds and performs corrective work.
7. CoW follows up.
8. Contractor submits evidence.
9. Relevant professional verifies the correction.
10. Defect is closed or reopened.

## 23.2 Site visit to consultant instruction

1. Site visit takes place.
2. Consultant records technical observation.
3. Consultant decides a formal instruction is necessary.
4. Instruction is drafted and issued.
5. Contractor acknowledges and responds.
6. CoW follows up.
7. Contractor submits evidence.
8. Relevant consultant verifies.
9. Instruction is closed or returned for further action.

## 23.3 Instruction to design and variation assessment

1. Instruction is issued.
2. Potential design, cost or programme impact is identified.
3. Relevant disciplines are notified.
4. Consultants assess design implications.
5. QS assesses financial implications.
6. PM assesses programme implications.
7. Revised documents are prepared where required.
8. A formal variation request is prepared if necessary.
9. Required approvals are obtained.
10. Approved changes are reflected in controlled contract and BOQ records.
11. The originating instruction remains linked to all resulting records.

## 23.4 Contractor progress to project reporting

1. Contractor submits progress.
2. CoW checks reported site progress.
3. Relevant professionals review technical work where required.
4. PM reviews project performance.
5. Progress information is updated.
6. Delays and constraints are recorded.
7. Reports are generated.

## 23.5 Contractor valuation to payment status

1. Contractor submits valuation.
2. QS reviews measured work and contract rates.
3. Relevant professionals confirm technical or physical work where necessary.
4. QS assesses the valuation.
5. Required certification authority reviews.
6. The certified amount is recorded.
7. Submission to the client is tracked.
8. Payment confirmation is recorded.
9. Outstanding amounts remain visible.

## 23.6 Meeting decision to completed action

1. Meeting is scheduled.
2. Participants attend.
3. Minutes and decisions are recorded.
4. Actions are assigned to responsible people.
5. Deadlines are established.
6. Actions are followed up.
7. Relevant formal instructions or variations are created separately where necessary.
8. Completed actions are retained in meeting history.

## 23.7 Completion and handover

1. Contractor requests completion assessment.
2. Final inspection takes place.
3. Outstanding works and defects are recorded.
4. Corrective actions are completed.
5. Required evidence is submitted.
6. Consultants verify relevant work.
7. Completion documents are reviewed.
8. Authorised completion records are issued.
9. Handover is documented.
10. The project moves into its appropriate post-completion status.

# 24. CORE BUSINESS RULES

The following rules should apply throughout PCPC unless PLENG approves an exception.

1. Every project record must belong to a project or have an explicitly defined organisational scope.
2. Project membership and site visit attendance are separate.
3. Site visits are single events with multiple participants and discipline contributions.
4. Observations, instructions and defects are different record types.
5. An instruction does not automatically constitute a defect.
6. A defect does not automatically create an instruction.
7. Contractor acknowledgement does not constitute completion.
8. Evidence submission does not constitute verification.
9. Contractor-reported progress is distinct from consultant-verified progress.
10. Physical progress is distinct from certified payment progress.
11. An instruction does not automatically authorise additional payment.
12. A potential impact is distinct from an approved variation.
13. Original contracts and BOQs must remain historically traceable.
14. Approved changes must be recorded through controlled revisions.
15. Client access is controlled by PM-approved sharing.
16. The Main Consultant Engineer provides cross-disciplinary oversight.
17. Relevant professional consultants remain the technical authority.
18. The CoW is the primary follow-up person for instructions.
19. ICT system administration does not confer engineering approval authority.
20. All authorised project participants should have access to relevant instruction history.
21. Access to view a record does not automatically grant editing rights.
22. Important decisions and changes must be auditable.
23. Automated OCR extraction requires human review before official confirmation.
24. Project completion requires the applicable inspection, verification and handover process.

# 25. RECOMMENDED DEVELOPMENT PRIORITIES

Once PLENG approves the business requirements, the backend can be planned in the following business-oriented phases.

## Phase 1 — Core project foundation

- User and role management.
- Project creation and management.
- Project assignments.
- Stakeholders.
- Document register.
- Audit history.
- Notifications.

## Phase 2 — Site operations

- Site visit management.
- SIM digitisation.
- Instruction management.
- Contractor responses.
- CoW follow-up.
- Evidence management.

## Phase 3 — Quality and progress control

- Defect management.
- Construction progress.
- Programme and milestone tracking.
- Contractor progress submissions.
- Verification workflows.

## Phase 4 — Commercial control

- Contract management.
- BOQ management.
- Design and impact assessment.
- Variation management.
- Valuations.
- Payment tracking.

## Phase 5 — Coordination and reporting

- Meetings.
- Meeting actions.
- Project reports.
- Cross-project dashboard.
- Scheduled reporting.
- Client summaries.

## Phase 6 — Completion and advanced capabilities

- Final inspections.
- Completion and handover.
- Post-completion defects.
- OCR and AI-assisted SIM extraction.
- Existing application integrations.
- Advanced performance reporting.

These are recommended business implementation priorities, not a final technical dependency plan.

# 26. DECISIONS REQUIRING PLENG APPROVAL

The following are the most important remaining decisions.

## 26.1 Governance and access

- Confirm the final role and permission matrix.
- Confirm whether consultants may view all project records but issue instructions only within their professional authority.
- Confirm who has final approval authority for technical, contractual and financial matters.
- Confirm the exact client information-sharing process.

## 26.2 Site operations

- Confirm visit request and approval workflows.
- Confirm emergency visit rules.
- Confirm the existing site visit application's future role.
- Confirm digital acknowledgement and physical SIM record status.

## 26.3 Quality management

- Confirm defect creation and approval authority.
- Confirm defect priorities and deadlines.
- Confirm CoW verification authority.
- Confirm when consultant verification is compulsory.
- Confirm instruction and defect closure rules.

## 26.4 Progress and programme

- Confirm how construction progress is measured.
- Confirm whether progress is primarily BOQ-based, programme-based or a combination.
- Confirm who validates progress.
- Confirm how programme revisions and extensions of time are approved.

## 26.5 Commercial management

- Confirm the contract forms and payment procedures used by PLENG.
- Confirm BOQ control and revision procedures.
- Confirm variation approval authority.
- Confirm valuation and certification responsibilities.
- Confirm how actual payments are recorded.

## 26.6 Integration

- Identify the current site visit application's data and API capabilities.
- Identify the existing workflow application's purpose and records.
- Decide which system owns each shared record.

# 27. FINAL RECOMMENDATION

PCPC should be treated as an integrated construction project control platform with a central project workspace and connected business modules.

The most important design decision is to maintain traceability across the complete construction process:

**Project → Site Visit → Observation → Defect / Instruction → Contractor Action → Evidence → Verification → Impact Assessment → Variation → Contract / BOQ Update → Valuation → Payment → Completion.**

Not every project event will pass through every stage. The system must support the relevant relationships without forcing unnecessary steps.

The backend should ultimately be modular, with each business capability having clearly defined responsibilities and interfaces.

However, the technical architecture should only be finalised after PLENG reviews and approves the business rules in this document.

---

# DOCUMENT CONTROL

| Item | Value |
|---|---|
| Document | PCPC Business Logic and Functional Requirements |
| Version | Draft 2.0 |
| Organisation | PLENG Limited Company |
| Status | Proposed for review |
| Previous version | Working Draft 1.0 |
| Next version | Draft 2.1 or Approved Requirements Baseline |
| Owner | PLENG |
| Intended audience | PLENG management, consultants, project managers, ICT and software developers |

**End of Document**