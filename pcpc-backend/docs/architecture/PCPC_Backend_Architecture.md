# PCPC Backend Architecture
 
**Project:** PLENG Construction Project Control (PCPC)\
**Document:** Backend Architecture README\
**Status:** Architecture proposal based on decisions confirmed on 6
November 2026\
**Backend:** Node.js · Express.js · TypeScript\
**Database:** PostgreSQL\
**API style:** Versioned REST API (`/api/v1`)\
**Frontend:** Next.js · React · TypeScript
 
------------------------------------------------------------------------
 
## 1. Purpose
 
This document describes the proposed backend architecture for PCPC. It
establishes the structure, responsibilities, technical boundaries, and
development conventions that should guide implementation.
 
The backend will support the PCPC web/PWA frontend and provide a central
API for project information, site visits, site instructions, defects,
documents, progress, commercial records, reporting, notifications, and
related workflows.
 
The architecture is intended to be modular and understandable by
multiple developers. It must not grow into one large `server.js` file.
 
> **Important:** This is an architecture baseline, not approval of every
> business rule. Unresolved business workflows and technical choices are
> identified in the final sections. Implementation should begin only
> after the relevant decisions have been reviewed and approved.
 
## 2. Confirmed architecture decisions
 
The following choices were explicitly selected:
 
  -----------------------------------------------------------------------
  Area                                Decision
  ----------------------------------- -----------------------------------
  Backend runtime                     Node.js
 
  Backend framework                   Express.js
 
  Backend language                    TypeScript
 
  Backend structure                   Feature-based modular structure
                                      (Option A)
 
  Database                            PostgreSQL
 
  PostgreSQL access                   Drizzle ORM with `pg`, with raw SQL
                                      where justified (Option A)
 
  Authentication                      Short-lived access token and
                                      refresh token using secure HttpOnly
                                      cookies (Option A)
 
  API style                           REST
 
  API versioning                      `/api/v1`
 
  Frontend                            Next.js and React
 
  Database access from browser        Not permitted; the browser
                                      communicates with the backend API
  -----------------------------------------------------------------------
 
### 2.1 What these decisions mean
 
-   **Feature-based structure:** Each business feature owns its routes,
    controllers, services, repositories, validation schemas, and
    feature-specific types.
-   **Drizzle ORM:** Provides typed database queries and schema
    definitions. The `pg` driver provides PostgreSQL connectivity. Raw
    SQL remains available for queries that are clearer or more efficient
    in SQL, including specialised PostgreSQL/PostGIS operations.
-   **Cookie-based authentication:** The browser receives tokens through
    secure, HttpOnly cookies rather than storing authentication tokens
    in JavaScript-accessible storage. Cookie, CSRF, refresh-token
    rotation, and logout behaviour must be implemented deliberately.
-   **Modular monolith:** The initial backend is one deployable Express
    application with internal feature boundaries. It is not a collection
    of microservices.
## 3. High-level system architecture
 
``` text
┌───────────────────────────────────────────┐
│            Next.js / React PWA            │
│                                           │
│ Pages · Components · Client-side state    │
│ Offline storage · Sync queue              │
└──────────────────────┬────────────────────┘
                       │ HTTPS / JSON
                       │ REST: /api/v1
                       ▼
┌───────────────────────────────────────────┐
│          Express.js + TypeScript          │
│                                           │
│ API routes and middleware                 │
│ Feature modules                           │
│ Authentication and authorisation          │
│ Business rules and workflows              │
│ File metadata and upload coordination     │
│ Background-job coordination               │
└──────────────────────┬────────────────────┘
                       │
            ┌──────────┴───────────┐
            ▼                      ▼
┌─────────────────────┐  ┌─────────────────────┐
│ PostgreSQL          │  │ Object/File Storage │
│                     │  │                     │
│ Application records │  │ Photos, scans, PDFs │
│ Relationships       │  │ Videos and evidence │
│ Audit history       │  │ Original documents  │
└─────────────────────┘  └─────────────────────┘
            │
            ▼
┌───────────────────────────────────────────┐
│ Optional supporting services              │
│ Redis / BullMQ · Email · OCR · Integrations│
└───────────────────────────────────────────┘
```
 
The browser must never connect directly to PostgreSQL. All access to
application data passes through the Express API, where authentication,
permissions, validation, and business rules are enforced.
 
## 4. Architectural style
 
### 4.1 Feature-based modular monolith
 
PCPC should begin as a **modular monolith**:
 
-   One backend application and deployment.
-   One PostgreSQL database initially.
-   Separate feature modules with clear responsibilities.
-   Shared infrastructure for cross-cutting concerns.
-   Explicit interfaces between features.
This avoids the operational complexity of microservices while keeping
the codebase organised enough to evolve.
 
A feature module should not reach into another feature's repository and
run its queries directly. Cross-feature operations should use an
exported service or another deliberately defined application interface.
 
### 4.2 Request flow
 
A typical API request follows this path:
 
``` text
HTTP request
    ↓
Route
    ↓
Authentication / authorisation middleware
    ↓
Request validation
    ↓
Controller
    ↓
Feature service
    ↓
Repository
    ↓
Drizzle ORM / PostgreSQL
    ↓
Service result
    ↓
Controller response
```
 
Responsibilities:
 
  -----------------------------------------------------------------------
  Layer                               Responsibility
  ----------------------------------- -----------------------------------
  Route                               Defines the HTTP method, URL,
                                      middleware, and controller handler
 
  Middleware                          Handles shared concerns such as
                                      authentication, permissions, rate
                                      limits, and request IDs
 
  Validation                          Validates request parameters, query
                                      strings, and bodies
 
  Controller                          Translates HTTP input into a
                                      service call and formats the HTTP
                                      response
 
  Service                             Implements business rules, workflow
                                      decisions, and coordination
 
  Repository                          Reads and writes data in PostgreSQL
 
  Types                               Defines feature-specific TypeScript
                                      types
 
  Constants                           Holds feature-specific constants
                                      and enumerations where appropriate
  -----------------------------------------------------------------------
 
**Important separation:** Controllers should not contain business
workflows or SQL queries. Repositories should not decide business
policy. Services should not depend on Express request/response objects.
 
## 5. Proposed project folder structure
 
The following is the proposed starting structure. Feature modules can be
added as their approved requirements become clear.
 
``` text
pcpc-backend/
│
├── src/
│   │
│   ├── app.ts
│   ├── server.ts
│   │
│   ├── config/
│   │   ├── env.ts
│   │   ├── database.ts
│   │   ├── cors.ts
│   │   ├── cookies.ts
│   │   └── logger.ts
│   │
│   ├── database/
│   │   ├── schema/
│   │   ├── migrations/
│   │   ├── seeds/
│   │   └── index.ts
│   │
│   ├── routes/
│   │   └── v1.routes.ts
│   │
│   ├── middleware/
│   │   ├── authenticate.ts
│   │   ├── authorize.ts
│   │   ├── validate-request.ts
│   │   ├── error-handler.ts
│   │   ├── not-found.ts
│   │   ├── request-id.ts
│   │   └── rate-limit.ts
│   │
│   ├── features/
│   │   ├── auth/
│   │   │   ├── auth.routes.ts
│   │   │   ├── auth.controller.ts
│   │   │   ├── auth.service.ts
│   │   │   ├── auth.repository.ts
│   │   │   ├── auth.validation.ts
│   │   │   ├── auth.types.ts
│   │   │   └── index.ts
│   │   │
│   │   ├── users/
│   │   ├── employees/
│   │   ├── roles/
│   │   ├── permissions/
│   │   ├── projects/
│   │   ├── project-members/
│   │   ├── stakeholders/
│   │   ├── site-visits/
│   │   ├── site-instructions/
│   │   ├── defects/
│   │   ├── progress/
│   │   ├── programmes/
│   │   ├── contracts/
│   │   ├── boq/
│   │   ├── variations/
│   │   ├── valuations/
│   │   ├── payments/
│   │   ├── meetings/
│   │   ├── documents/
│   │   ├── reports/
│   │   ├── notifications/
│   │   ├── audit-logs/
│   │   ├── dashboards/
│   │   ├── sync/
│   │   └── integrations/
│   │
│   ├── infrastructure/
│   │   ├── storage/
│   │   ├── email/
│   │   ├── queue/
│   │   ├── cache/
│   │   ├── ocr/
│   │   └── integrations/
│   │
│   ├── jobs/
│   │   ├── notifications/
│   │   ├── report-generation/
│   │   ├── document-processing/
│   │   └── scheduled-tasks/
│   │
│   ├── shared/
│   │   ├── errors/
│   │   ├── types/
│   │   ├── utils/
│   │   ├── constants/
│   │   └── validators/
│   │
│   └── docs/
│       └── openapi/
│
├── tests/
│   ├── unit/
│   ├── integration/
│   └── e2e/
│
├── drizzle/
│   └── migrations/
│
├── .env.example
├── .gitignore
├── drizzle.config.ts
├── package.json
├── tsconfig.json
└── README.md
```
 
### 5.1 Typical feature folder
 
For example, `site-instructions`:
 
``` text
features/
└── site-instructions/
    ├── site-instructions.routes.ts
    ├── site-instructions.controller.ts
    ├── site-instructions.service.ts
    ├── site-instructions.repository.ts
    ├── site-instructions.validation.ts
    ├── site-instructions.types.ts
    ├── site-instructions.constants.ts
    └── index.ts
```
 
The `index.ts` file exposes only the public parts of the feature that
other modules are allowed to use. Not every feature must contain every
file on day one; add files when the feature requires them.
 
## 6. Application entry points and routing
 
Keep application construction separate from starting the network server.
 
-   `app.ts`: creates the Express application, registers global
    middleware, mounts API routes, and registers error handling.
-   `server.ts`: loads the application and starts listening on the
    configured port.
-   `routes/v1.routes.ts`: mounts feature routers under the `/api/v1`
    prefix.
Example route organisation:
 
``` text
/api/v1/auth
/api/v1/users
/api/v1/projects
/api/v1/site-visits
/api/v1/site-instructions
/api/v1/defects
/api/v1/documents
/api/v1/reports
```
 
Use plural resource names for collection endpoints. Use HTTP methods
consistently: `GET` to retrieve, `POST` to create or initiate an action,
`PATCH` to partially update, and `DELETE` only where deletion is
permitted by the business rules.
 
## 7. PostgreSQL and data access
 
### 7.1 Selected approach: Drizzle ORM + `pg`
 
The backend will use:
 
-   PostgreSQL as the relational database.
-   Drizzle ORM for typed schema definitions and common queries.
-   `pg` as the PostgreSQL driver/pool.
-   Raw SQL for cases where it is more suitable than an ORM query.
Database connection and Drizzle initialisation should be centralised in
the database/configuration layer. Feature repositories receive access
through this shared database connection rather than opening their own
connections.
 
### 7.2 Repository conventions
 
Repositories should:
 
-   Contain database queries for their feature.
-   Accept typed inputs and return typed results.
-   Avoid Express-specific objects.
-   Avoid sending HTTP responses.
-   Avoid implementing workflow decisions.
-   Use transactions where a business operation requires multiple
    database writes to succeed or fail together.
Services coordinate repositories and other feature services. For
multi-feature operations, transaction boundaries must be designed
carefully rather than hidden across unrelated repositories.
 
### 7.3 Schema and migrations
 
-   Keep schema definitions in a discoverable database schema directory.
-   Commit database migrations to version control.
-   Apply migrations deliberately in each environment.
-   Do not rely on production auto-sync of schema definitions.
-   Use seed scripts for controlled development/test data.
-   Add foreign keys, unique constraints, indexes, and check constraints
    where they enforce genuine data rules.
PostGIS may be introduced if approved project mapping or geographic
queries require it. It should not be added merely because PCPC stores a
project location.
 
## 8. Authentication and authorisation
 
### 8.1 Selected authentication approach
 
Use short-lived access tokens and refresh tokens delivered in secure
HttpOnly cookies.
 
The detailed implementation must define:
 
-   Access-token lifetime.
-   Refresh-token lifetime and rotation.
-   Refresh-token storage and revocation strategy.
-   Cookie `HttpOnly`, `Secure`, `SameSite`, path, and domain settings.
-   CSRF protection appropriate to the cookie and deployment model.
-   Login, logout, refresh, password reset, and session-revocation
    behaviour.
-   Behaviour when a user changes password or their account is disabled.
Do not store authentication tokens in `localStorage` or other
JavaScript-readable persistent storage.
 
### 8.2 Authentication is not authorisation
 
Authentication answers: **Who is signed in?**
 
Authorisation answers: **What is this person allowed to do on this
project and record?**
 
PCPC needs more than a simple global role check. The design should
account for:
 
1.  User identity and account status.
2.  Organisational role (for example consultant, contractor, client,
    CoW, or ICT administrator).
3.  Project membership or assignment.
4.  Professional discipline and authority.
5.  Action-level permission.
6.  Record-level visibility and confidentiality.
A consultant may be assigned to several projects, and the same person
may have different responsibilities on different projects. The
permission model must therefore support project-scoped access.
 
The shared Consultant Portal should not imply that every consultant can
issue or approve every type of technical instruction. Visibility,
creation, issue, verification, and approval permissions should be
separately defined.
 
### 8.3 Client visibility
 
Client-facing records should be shared through explicit rules and/or
PM-controlled publication. Internal PLENG assessments and discussions
must not become visible to clients or contractors merely because they
concern the same project.
 
## 9. File and document handling
 
PCPC will handle site photographs, scans of the physical Site
Instruction Manual, drawings, reports, evidence, certificates, and other
project documents.
 
Recommended separation:
 
-   Store file bytes in object/file storage.
-   Store file metadata and relationships in PostgreSQL.
-   Use a storage service abstraction so the application is not tied to
    one storage provider.
-   Validate file type, size, and access permissions.
-   Use controlled download/upload URLs or authenticated streaming, as
    appropriate.
-   Record who uploaded a file, when, and which project/record it
    belongs to.
-   Do not expose private storage locations as public links.
A document record may include project, document category, version,
uploader, upload time, original filename, storage key, checksum, and
links to related records.
 
### 9.1 Site Instruction Manual digitisation
 
For scanned or photographed Site Instruction Manual pages, preserve
three separate representations:
 
1.  Original photograph or scan.
2.  OCR/AI-extracted draft text.
3.  Human-reviewed and confirmed structured instruction.
OCR output must not silently replace the original source or become an
official instruction without the required human review. Technical terms,
dimensions, drawing references, and specification details must be
reviewable against the original image.
 
## 10. Offline support and synchronisation
 
The Next.js PWA may need to capture information when connectivity is
unreliable. Offline behaviour must be designed as an explicit API
capability, not treated as ordinary CRUD with delayed requests.
 
The backend sync design should support:
 
-   Client-generated IDs for locally created records where required.
-   Idempotency keys or equivalent duplicate-submission protection.
-   Server-generated record IDs.
-   A mapping between client IDs and server IDs.
-   Retry-safe operations.
-   Clear validation and conflict responses.
-   Version or update metadata to detect stale changes.
-   Preservation of pending client operations after a failed sync.
-   Audit history for accepted changes.
### 10.1 Media ID mapping
 
For media registered as part of a parent-record creation or evidence
submission, the client supplies a `clientId`. The server returns the
created media record with both the server-generated `id` and the
supplied `clientId`. The client uses this mapping to associate a later
binary upload with the correct server media record.
 
This mapping must be retained in the API contract and tested. Do not
assume that the local pending attachment ID and server media ID are the
same.
 
### 10.2 Conflict policy
 
Do not silently overwrite a newer server record with an older offline
copy. The API should return enough information for the client to resolve
the conflict or request user intervention. The exact merge policy must
be defined per record type because a site instruction, attendance
record, and draft note may have different rules.
 
## 11. Background processing and integrations
 
Some tasks should not hold an HTTP request open while they run. Examples
include:
 
-   Email notification delivery.
-   Scheduled reminders and escalation.
-   PDF/Excel report generation.
-   OCR and document processing.
-   Large file processing.
-   External system synchronisation.
A queue such as BullMQ with Redis is a proposed option when these
workloads are introduced. It is not a requirement to add Redis before
there is a confirmed job-processing need.
 
Background jobs should be retryable, observable, and safe against
duplicate execution. Failed jobs should be logged and made visible to
the appropriate operational monitoring process.
 
External integrations should be isolated behind integration
services/adapters. The PCPC business logic should not depend directly on
a specific external provider's SDK throughout the feature modules.
 
## 12. Notifications
 
Notifications should be generated from business events rather than
scattered ad hoc email calls inside controllers.
 
Examples of events include:
 
-   A site instruction is issued.
-   A contractor acknowledges or responds to an instruction.
-   Evidence is submitted.
-   Evidence is rejected or accepted.
-   A deadline is approaching or has passed.
-   A critical defect is recorded.
-   A site visit is scheduled or changed.
-   A report or document is ready.
The notification feature should determine recipients using project
assignments, permissions, responsibility, and event type. In-app and
email notifications are proposed initial channels. SMS and WhatsApp can
be considered later; WhatsApp should not replace the official PCPC
record.
 
ICT operational alerts should cover system failures such as failed
uploads, background-job errors, sync failures, and integration problems.
ICT should not automatically receive every routine engineering
notification.
 
## 13. Audit history
 
PCPC handles project decisions and formal construction records.
Important changes should therefore be traceable.
 
The audit design should capture, as applicable:
 
-   Actor/user.
-   Action performed.
-   Record and project affected.
-   Timestamp.
-   Previous and new values or a meaningful change summary.
-   Reason/comment where required.
-   Request or correlation ID where useful.
Audit history is especially important for instructions,
acknowledgements, contractor responses, evidence, verification,
deadline/priority changes, defects, variations, document versions,
permissions, and publication of client-facing information.
 
Audit logs should not be treated as ordinary editable records. Access to
audit history should be permission-controlled.
 
## 14. API conventions
 
### 14.1 Base path
 
``` text
/api/v1
```
 
### 14.2 Request and response conventions
 
-   Use JSON for normal API request and response bodies.
-   Use consistent naming conventions across endpoints.
-   Validate path parameters, query parameters, and request bodies.
-   Return appropriate HTTP status codes.
-   Use pagination for potentially large collections.
-   Support documented filtering and sorting.
-   Use a consistent error response format.
-   Avoid exposing stack traces, SQL details, secrets, or internal paths
    to clients.
-   Include a request/correlation ID in logs and, where useful,
    responses.
Illustrative success response:
 
``` json
{
  "success": true,
  "data": {
    "id": "record-id"
  },
  "meta": {}
}
```
 
Illustrative error response:
 
``` json
{
  "success": false,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "The request could not be processed.",
    "details": []
  },
  "requestId": "request-id"
}
```
 
These are proposed response shapes; exact envelope and error conventions
should be agreed before implementation and then applied consistently.
 
### 14.3 API documentation
 
Use an OpenAPI specification and a developer-facing API reference. The
specification should document authentication, permissions,
request/response schemas, status codes, pagination, filtering, and error
codes.
 
## 15. Error handling, logging, and security
 
### Error handling
 
-   Use centralised Express error middleware.
-   Use typed/application errors for expected failure cases.
-   Convert unexpected errors into safe generic responses.
-   Do not leak stack traces to production clients.
-   Ensure asynchronous route errors reach the central handler.
### Logging
 
-   Use structured logs.
-   Include request IDs/correlation IDs.
-   Record relevant operational events and failures.
-   Do not log passwords, access tokens, refresh tokens, secrets, or
    unnecessary personal data.
### Security baseline
 
-   Enforce HTTPS in deployed environments.
-   Validate and normalise input.
-   Use parameterised database queries.
-   Configure CORS for the known frontend origin(s).
-   Apply suitable rate limits, especially to authentication endpoints.
-   Use secure cookie settings and CSRF protection.
-   Check project and record permissions on the server for every
    protected operation.
-   Validate file uploads and restrict access to private files.
-   Keep secrets in environment/secret management, not source control.
-   Keep dependencies updated and run security checks.
## 16. Testing strategy
 
Use separate levels of testing:
 
  -----------------------------------------------------------------------
  Test type                           What it verifies
  ----------------------------------- -----------------------------------
  Unit tests                          Service rules, validation,
                                      permission decisions, and utilities
 
  Integration tests                   Repositories, database constraints,
                                      transactions, and feature
                                      interactions
 
  API tests                           Routes, middleware, authentication,
                                      authorisation, validation, and
                                      responses
 
  End-to-end tests                    Important workflows across multiple
                                      features and the API
  -----------------------------------------------------------------------
 
Vitest or Jest are candidates for the test runner; the final choice
remains open. Supertest is a suitable candidate for Express API testing.
 
High-risk workflows should receive explicit tests, including:
 
-   Project-scoped access.
-   Instruction issue, acknowledgement, response, evidence,
    verification, and reopening.
-   Defect lifecycle.
-   Offline retry and idempotency.
-   Client/contractor visibility boundaries.
-   Media client-ID/server-ID mapping.
-   Audit history.
-   Refresh-token rotation and revocation.
## 17. Deployment and environments
 
Recommended logical separation:
 
-   Next.js frontend deployment.
-   Express API deployment.
-   PostgreSQL database service.
-   Object/file storage service.
-   Optional Redis/worker deployment when background processing requires
    it.
Maintain separate development, test/staging, and production
configuration. Use environment variables or a secrets manager for
credentials and environment-specific settings. Database migrations
should be applied through a controlled deployment step.
 
The initial application can be deployed as one API service. Worker
processes can be separated later if background workload or operational
needs justify it.
 
## 18. Proposed feature boundaries
 
The folder structure is a starting map, not a final commitment that
every folder must be implemented immediately.
 
  -----------------------------------------------------------------------
  Feature                             Main responsibility
  ----------------------------------- -----------------------------------
  Auth                                Login, logout, refresh,
                                      password/session lifecycle
 
  Users                               User accounts and profile data
 
  Employees                           PLENG employee information and
                                      professional details
 
  Roles / Permissions                 Role definitions and permission
                                      evaluation
 
  Projects                            Project records, lifecycle, core
                                      project information
 
  Project Members                     Project-specific assignments and
                                      access
 
  Stakeholders                        Contractor, client, CoW, and other
                                      project parties
 
  Site Visits                         Visit requests, scheduling,
                                      attendance, visit records
 
  Site Instructions                   Instruction issue, acknowledgement,
                                      response, follow-up, verification
 
  Defects                             Defect records, assignment,
                                      correction, verification
 
  Progress                            Progress updates and project
                                      progress records
 
  Programmes                          Construction programme and
                                      schedule-related records
 
  Contracts                           Contract information and contract
                                      documents
 
  BOQ                                 Bills of quantities and relevant
                                      item records
 
  Variations                          Change/variation assessment and
                                      approval workflow
 
  Valuations                          Valuation records and assessment
 
  Payments                            Payment records and status
 
  Meetings                            Meeting records, minutes, actions
 
  Documents                           File metadata, versions, access,
                                      and record links
 
  Reports                             Report queries, generation, export,
                                      and schedules
 
  Notifications                       In-app/email notifications and
                                      delivery tracking
 
  Audit Logs                          Traceability of important actions
                                      and changes
 
  Dashboards                          Permission-aware dashboard
                                      summaries
 
  Sync                                Offline synchronisation and
                                      idempotency handling
 
  Integrations                        Adapters to external systems
  -----------------------------------------------------------------------
 
The exact boundaries and dependencies must be checked against the
approved business requirements. For example, an instruction may trigger
a variation assessment, but issuing an instruction must not itself
create or approve a variation.
 
## 19. Development conventions
 
1.  Keep business features in `src/features/`.
2.  Keep feature-specific routes, controllers, services, repositories,
    validation, and types inside that feature.
3.  Keep shared infrastructure and middleware outside feature folders.
4.  Keep controllers thin.
5.  Keep SQL/database access in repositories or explicitly designated
    data-access components.
6.  Keep business rules in services.
7.  Do not import another feature's repository directly.
8.  Expose deliberate public interfaces from each feature's `index.ts`.
9.  Validate all untrusted API input.
10. Use database transactions for operations that must be atomic.
11. Add tests alongside the feature's behaviour.
12. Update API documentation when endpoints or schemas change.
13. Do not add dependencies or infrastructure without a clear
    requirement.
14. Do not turn `server.ts`, `app.ts`, or a shared utility into a
    dumping ground for business logic.
## 20. Proposed implementation sequence
 
This sequence is a recommendation. It does not authorise implementation
until the architecture and outstanding decisions are approved.
 
### Stage 1 --- Backend foundation
 
-   Initialise Node.js, Express, and TypeScript project.
-   Configure scripts, linting, formatting, and environment validation.
-   Create `app.ts` and `server.ts`.
-   Configure PostgreSQL connection, Drizzle, and migrations.
-   Add central error handling, request IDs, logging, and health
    endpoint.
-   Mount `/api/v1`.
-   Establish API response and validation conventions.
### Stage 2 --- Identity and access
 
-   Implement users and authentication.
-   Implement refresh-token rotation and session revocation.
-   Implement roles, permissions, and project membership.
-   Add tests for project-scoped access and role boundaries.
### Stage 3 --- Project foundation
 
-   Implement projects, stakeholders, project members, and documents.
-   Establish project-level audit history and access rules.
### Stage 4 --- Core implementation workflows
 
-   Implement site visits.
-   Implement Site Instruction Manual records and site instructions.
-   Implement defects and evidence.
-   Implement contractor and CoW actions.
-   Implement verification and follow-up history.
### Stage 5 --- Commercial and progress workflows
 
-   Implement progress, programmes, contracts, BOQ, variations,
    valuations, and payments according to approved requirements.
-   Connect technical/design changes to cost and time assessment without
    treating an instruction as automatic variation approval.
### Stage 6 --- Reporting, notifications, and integrations
 
-   Implement dashboards and reports.
-   Add scheduled/on-demand report generation.
-   Add notification delivery and escalation.
-   Add external integrations and OCR processing when their requirements
    and interfaces are confirmed.
### Stage 7 --- Offline synchronisation hardening
 
-   Implement sync endpoints and idempotency.
-   Implement client/server ID mapping for media.
-   Test retries, conflicts, and interrupted uploads.
-   Verify the end-to-end PWA offline workflows.
------------------------------------------------------------------------
 
## 21. Decisions still to be confirmed before implementation
 
The three architecture selections are confirmed. The following items
remain proposals or open decisions and must not be silently treated as
approved.
 
  -----------------------------------------------------------------------
  Topic                               Current proposal / open question
  ----------------------------------- -----------------------------------
  Existing backend                    Decide whether to migrate the
                                      current large `server.js`
                                      incrementally or build a clean
                                      backend and migrate required
                                      behaviour/data deliberately.
 
  Runtime version                     Select and pin the supported
                                      Node.js LTS version.
 
  Package manager                     Select npm, pnpm, or another
                                      package manager.
 
  Validation library                  Select a schema validation library
                                      and standardise its use.
 
  Test tools                          Choose Vitest or Jest; confirm API
                                      test setup.
 
  API response envelope               Approve exact success, error,
                                      pagination, and validation response
                                      formats.
 
  Token/session policy                Set access and refresh lifetimes,
                                      rotation, revocation, cookie
                                      settings, and CSRF approach.
 
  Permission model                    Approve role, project membership,
                                      discipline authority, record
                                      visibility, and action-level
                                      permissions.
 
  Database migrations                 Confirm migration workflow and
                                      deployment responsibility.
 
  File storage                        Select storage provider and
                                      upload/download strategy.
 
  Background jobs                     Decide when Redis/BullMQ is needed
                                      and where workers run.
 
  Offline conflict rules              Define conflict behaviour by record
                                      type and which records can be
                                      edited offline.
 
  Site visit platform                 Decide how PCPC relates to the
                                      existing consultant site-visit
                                      application: integration,
                                      synchronisation, import, or
                                      separate records initially.
 
  Cross-project dashboard             Confirm the source of project data
                                      and integration approach for the
                                      existing PLENG workflow
                                      application.
 
  OCR                                 Confirm provider/technology,
                                      processing workflow, and human
                                      review permissions.
 
  Geospatial support                  Confirm whether PostGIS is required
                                      for project/site mapping.
 
  Deployment                          Select hosting, environments,
                                      backups, monitoring, and secrets
                                      management.
  -----------------------------------------------------------------------
 
### 21.1 Important business rules still requiring approval
 
Architecture must support the business rules, but should not invent
them. The following need final confirmation in the business
requirements:
 
-   Site visit request, approval, scheduling, cancellation, and
    emergency processes.
-   Final site instruction statuses and transition rules.
-   Who may issue, amend, withdraw, supersede, verify, and close each
    instruction category.
-   Acknowledgement and escalation deadlines.
-   Contractor assignment and response rules.
-   CoW verification authority versus consultant technical verification.
-   Defect severity, ownership, due dates, and closure rules.
-   Client-facing publication and PM approval rules.
-   Variation approval authority and contract/payment workflow.
-   Data retention, archival, and deletion rules.
## 22. Architecture principles to preserve
 
-   One API boundary between the frontend and database.
-   Feature-based modular organisation.
-   Business logic in services, not controllers.
-   Database access in repositories.
-   Project-scoped, server-enforced permissions.
-   Traceable history for important project decisions.
-   Original evidence retained alongside extracted or derived
    information.
-   Offline operations designed for retries and conflicts.
-   Technical instructions, defects, contractor claims, and approved
    variations remain distinct records.
-   Build only what the approved requirements justify.
------------------------------------------------------------------------
 
**Next architecture activity:** review the unresolved decisions in
Section 21, beginning with the existing backend migration strategy and
the authentication/permission details. Once those decisions and the
business workflows are approved, the architecture can be converted into
an implementation-ready folder plan and API contract.