# PCPC Engineering Rules and Pre-Coding Solutions
 
**Purpose:** Standing instructions for building the PCPC backend. They resolve known risks *before* feature coding starts. Treat these as defaults. Change one only by recording a short decision note (ADR) in `/docs/decisions`.
 
**Precedence:** The Business Requirements (Draft 2.0) and the Backend Architecture README remain the source of truth. These rules add to them and must not contradict them. Unapproved business rules must stay configurable (see Rule 1).
 
---
 
## A. High-risk rules (expensive to fix later)
 
### Rule 1. Keep unapproved business rules data-driven
- Define each workflow (instruction, defect, variation, valuation, site visit) as a **state-machine config**: allowed statuses, allowed transitions, and which role or permission may trigger each one.
- Keep one config file per feature, for example `site-instructions.workflow.ts`.
- Never scatter `if (role === 'qs')` checks through services.
- Store roles, permissions and role-to-permission mappings in the database or a seeded config.
- Result: when PLENG changes a rule, edit config, not service logic.
- Treat "Overdue" as a computed condition, not a status.
### Rule 2. Central authorisation policy
- Implement a single function, `can(user, action, resource, projectContext)`. It is the only place permission logic lives.
- Keep these permissions separate: `view`, `create`, `edit`, `issue`, `verify`, `approve`, `manage`.
- Evaluate: account status, organisation role, project membership, discipline, action, and record visibility.
- Add a `visibility` field (`internal` | `contractor` | `client`) to relevant records from day one.
- Enforce permissions on the server for every protected operation.
- Write the tests for project-scoped access and role boundaries **before** feature code.
- Professional authority is separate from system access: ICT admin, PM approval and Main Consultant Engineer oversight do not imply technical or contractual approval.
### Rule 3. Audit trail and immutability from day one
- Create an append-only `audit_logs` table.
- Write each audit entry **in the same transaction** as the change it records.
- Capture: user, action, record, project, timestamp, previous value, new value, reason, request ID.
- Revoke `UPDATE` and `DELETE` on the audit table for the application's database user.
- Use revision tables or a `version` column for instructions, BOQ items, documents/drawings, contracts and variations.
- Never hard-delete business records. Use status changes or soft-delete.
- Never overwrite the original contract sum, completion date, BOQ or approved drawing. Record changes as controlled revisions.
### Rule 4. Offline sync is a designed API capability
- **Decide scope first.** Default:
  - Offline **may create**: site visit notes, observations, draft defects, attendance, photos.
  - Offline **must not edit**: issued instructions or any approved or verified record.
- Use client-generated UUIDs (UUIDv7) as `clientId`.
- Create an `idempotency_keys` table (key, user, request hash, stored response). Retried requests return the stored response, not a duplicate.
- Use an **outbox queue** in IndexedDB on the client. Keep pending operations after a failed sync.
- Give each record a `version` or `updated_at`. Reject stale writes with `409 Conflict` and return enough data to resolve the conflict.
- Do not silently overwrite a newer server record with an older offline copy. Define merge policy per record type.
- **Two-step media upload:**
  1. Register media metadata with `clientId`. The server returns `id` and `clientId`.
  2. Upload the binary (resumable where possible) and attach it using that mapping.
- Never assume the local attachment ID equals the server media ID. Test the mapping.
---
 
## B. Medium-risk rules (decide now, cheap if done early)
 
### Rule 5. Existing `server.js`: inventory, then strangle
- First inventory it: endpoints, tables, authentication, and what users depend on.
- Default to a **clean new backend** using a strangler approach:
  - Run the old server behind a reverse proxy.
  - Port one feature at a time.
  - Write a one-time, repeatable data migration script.
- Do not refactor the old file in place.
### Rule 6. Cookie authentication with Next.js
- Serve the frontend and API on the **same site** (for example `app.example.com` and `api.example.com`, or proxy `/api`).
- Cookies: `HttpOnly`, `Secure`, `SameSite=Lax`, with explicit path and domain.
- Protect mutating requests with a CSRF token or a required custom header.
- Rotate refresh tokens with **reuse detection**. Store only hashed refresh tokens in the database.
- Revoke sessions when a password changes or an account is disabled.
- Apply rate limits to authentication endpoints.
- Never store tokens in `localStorage` or other JavaScript-readable storage.
- In the service worker, **do not cache authenticated API responses by default**, and clear caches on logout.
- Ensure Next.js server-side fetches forward cookies deliberately.
### Rule 7. Organisations as a first-class entity
- Create `organisations` (PLENG, clients, contractors) and `project_organisations` (organisation plus its role on a project).
- Users belong to an organisation. Project membership sits on top of that.
- Support "assigned to contractor team" through real entities, not free text.
- Record project membership and site visit attendance separately.
### Rule 8. Control cross-feature coupling
- Link related records through **link tables** (for example `defect_instruction_links`), supporting many-to-many.
- Use an in-process **domain event bus** (`InstructionIssued`, `EvidenceSubmitted`, `DefectClosed`). Notifications and audit subscribe to events. Controllers do not call email code directly.
- Do not import another feature's repository. Use the exported public service in its `index.ts`.
- Enforce boundaries automatically in CI with `dependency-cruiser` or `eslint-plugin-boundaries`.
- Preserve the rules: an instruction never auto-creates a defect or variation, and closing one record never auto-closes another.
### Rule 9. Transactions across repositories
- Repositories accept an optional `tx` parameter, or services use a `withTransaction(async (tx) => ...)` helper.
- Services own transaction boundaries. Repositories never hide them.
- Use a transaction for any operation with multiple writes (change plus audit entry plus event outbox).
### Rule 10. Human-readable reference numbers
- Use a per-project, per-type **counter table**.
- Increment with `UPDATE ... RETURNING` in the same transaction as the insert.
- Add a unique constraint on `(project_id, record_type, number)`.
- Never use `MAX()+1`. It fails under concurrency.
- Examples: `SV-0012`, `INS-0045`, `DEF-0108`.
### Rule 11. File storage
- Choose an S3-compatible provider (S3, Cloudflare R2, or MinIO for local development) behind a **storage interface**.
- Use **presigned URLs** for upload and download. Never expose private storage as public links.
- Store in PostgreSQL: storage key, original filename, MIME type, size, checksum, uploader, upload time, project and record links.
- Validate file type, size and permissions.
- Compress or resize photos on the client while retaining a reference to the original.
---
 
## C. Lower-risk rules (easy to forget)
 
### Rule 12. Background jobs
- Start with **pg-boss** (queue on existing PostgreSQL). Do not add Redis until a confirmed need.
- Hide the queue behind an abstraction so BullMQ can replace it later.
- Jobs must be retryable, idempotent and observable. Log failures and alert ICT.
### Rule 13. Integrations with existing PLENG applications
- Do the investigation now: for each application, record its data, API, owner and purpose on one page.
- Decide which system owns each shared record.
- Store `external_id` and `external_source` on shared records.
- Use an adapter layer under `infrastructure/integrations`.
- Prevent duplicates on repeated imports. Record sync failures. Preserve the original source.
### Rule 14. OCR and AI-assisted SIM extraction
- Defer implementation, but model it in the schema from the start.
- Keep three separate representations: original image, extracted draft text, human-confirmed structured record.
- AI never issues or approves an instruction. A consultant must review and confirm.
- Technical wording, measurements, reinforcement details and drawing references stay reviewable against the original image.
### Rule 15. Data retention and privacy
- Ask PLENG for retention, archival and deletion rules.
- Confirm the applicable data-protection law.
- Do not log passwords, tokens, secrets or unnecessary personal data.
### Rule 16. Dates, time and money
- Store timestamps as UTC `timestamptz`. Store calendar dates (contract dates and similar) as `date`.
- Store money as `numeric`, never floating point.
- Store currency per contract.
- Agree rounding and calculation rules with the QS before building valuations.
---
 
## D. Pinned technical defaults
 
| Decision | Default |
|---|---|
| Node.js | Current LTS, pinned in `.nvmrc` and `package.json` `engines` |
| Package manager | pnpm |
| Validation | Zod (shared with frontend; can generate OpenAPI) |
| Tests | Vitest + Supertest, using a real PostgreSQL test database (Testcontainers) |
| Logging | pino, structured, with request IDs |
| API envelope | `{ success, data, meta }` and `{ success: false, error: { code, message, details }, requestId }` |
| IDs | UUIDv7 primary keys |
| Migrations | Drizzle Kit; generated, reviewed in pull requests, applied in a controlled deploy step; no production auto-sync |
| Queue | pg-boss (upgrade to BullMQ only if justified) |
| Boundary checks | dependency-cruiser or eslint-plugin-boundaries in CI |
 
Also:
- Set up CI before the first feature: lint, typecheck, test, boundary check.
- Record each decision as a one-paragraph ADR in `/docs/decisions`.
---
 
## E. Safe starting scope (build these first)
 
1. **Scaffold:** project setup, environment validation, logging, centralised error handling, request IDs, health endpoint, `/api/v1` mount, CI.
2. **Database foundation:** organisations, users, roles, permissions, projects, project members, audit log, idempotency keys, reference counters.
3. **Authentication and authorisation:** login, refresh rotation, logout, session revocation, the central `can()` policy, with tests.
4. **Documents and files:** metadata plus presigned uploads.
5. **Vertical slice:** site visit, then observation, then instruction, end to end, including one offline-created record.
**Defer** variations, valuations, payments and contract/BOQ workflows until PLENG approves the contract forms and approval authority.
 
---
 
## F. Items to confirm with PLENG (keep configurable until answered)
 
- Final role and permission matrix, and who approves technical, contractual and financial matters.
- Site visit request, approval and emergency process.
- Instruction and defect statuses, transitions, and closure rules.
- CoW verification authority versus mandatory consultant verification.
- Acknowledgement and escalation deadlines.
- Client-facing publication and PM approval rules.
- Which records can be edited offline.
- Contract forms, variation approval authority, valuation and certification responsibilities.
- Ownership of records shared with the existing site visit and workflow applications.
- Data retention, archival and deletion rules.
- Storage provider, OCR provider, PostGIS need, hosting and backups.
---
 
## G. Always-on development conventions
 
1. Features live in `src/features/`; each owns its routes, controller, service, repository, validation and types.
2. Controllers stay thin. Business rules live in services. SQL lives in repositories.
3. Services never depend on Express request or response objects.
4. Expose only deliberate public interfaces from each feature's `index.ts`.
5. Validate all untrusted input (params, query, body, uploads).
6. Use parameterised queries. Add foreign keys, unique, check constraints and indexes where they enforce real rules.
7. Paginate collections. Document filtering and sorting.
8. Update the OpenAPI specification whenever endpoints or schemas change.
9. Add tests alongside behaviour. Prioritise: project-scoped access, instruction lifecycle, defect lifecycle, offline retry and idempotency, client/contractor visibility, media ID mapping, audit history, refresh-token rotation.
10. Do not add dependencies or infrastructure without a clear requirement.
11. Do not turn `app.ts`, `server.ts` or shared utilities into a dumping ground for business logic.