import { sql } from 'drizzle-orm';
import {
  check,
  date,
  foreignKey,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  type AnyPgColumn,
} from 'drizzle-orm/pg-core';
import { ATTENDANCE_STATUSES, INSTRUCTION_STATUSES, INSTRUCTION_TYPES, RECORD_METHODS, RESPONSE_KINDS, SITE_REPORT_KINDS, SITE_VISIT_STATUSES, SITE_VISIT_TYPES, SUGGESTION_STATUSES, VISIBILITIES } from '../../shared/constants/database.js';
import { disciplines } from './disciplines.js';
import { projectOrganisations, projects } from './projects.js';
import { users } from './users.js';
import {
  createdAt,
  deletedAt,
  sqlValueList,
  updatedAt,
  uuidPk,
  versionColumn,
} from './_helpers.js';

const tz = { withTimezone: true, mode: 'date' } as const;

// Site visits are single events with many participants. Attendance is its own
// table: project membership is NOT attendance (Business Rule 2).
export const siteVisits = pgTable(
  'site_visits',
  {
    id: uuidPk(),
    projectId: uuid('project_id').notNull(),
    reference: text('reference').notNull(),
    visitType: text('visit_type').notNull().default('routine'),
    status: text('status').notNull().default('open'),
    purpose: text('purpose').notNull(),
    locationText: text('location_text'),
    constructionStage: text('construction_stage'),
    scheduledAt: timestamp('scheduled_at', tz),
    requestedBy: uuid('requested_by').notNull(),
    decidedBy: uuid('decided_by'),
    decidedAt: timestamp('decided_at', tz),
    decisionReason: text('decision_reason'),
    // Optional note on why an emergency inspection was opened. Nobody approves an inspection, so nothing here is mandatory.
    emergencyReason: text('emergency_reason'),
    // The optional checklist at the top of the page: site report, site instructions, site incident. Any combination, or none.
    reportKinds: text('report_kinds').array().notNull().default(sql`'{}'::text[]`),
    completedAt: timestamp('completed_at', tz),
    // The contractor acknowledged the whole set of instructions at the closing meeting (they signed the Site Instruction Book).
    // The project manager writes it down: who the contractor was, how and when it was said, and who wrote it.
    acknowledgedAt: timestamp('acknowledged_at', tz),
    acknowledgedByUserId: uuid('acknowledged_by_user_id'),
    acknowledgementRecordedBy: uuid('acknowledgement_recorded_by'),
    acknowledgementMethod: text('acknowledgement_method'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    deletedAt: deletedAt(),
    version: versionColumn(),
  },
  (table) => [
    foreignKey({ name: 'site_visits_project_fk', columns: [table.projectId], foreignColumns: [projects.id] }).onDelete('restrict'),
    foreignKey({ name: 'site_visits_requested_by_fk', columns: [table.requestedBy], foreignColumns: [users.id] }).onDelete('restrict'),
    foreignKey({ name: 'site_visits_decided_by_fk', columns: [table.decidedBy], foreignColumns: [users.id] }).onDelete('restrict'),
    check('site_visits_type_check', sql`${table.visitType} IN (${sqlValueList(SITE_VISIT_TYPES)})`),
    check('site_visits_status_check', sql`${table.status} IN (${sqlValueList(SITE_VISIT_STATUSES)})`),
    check('site_visits_report_kinds_check', sql`${table.reportKinds} <@ ARRAY[${sqlValueList(SITE_REPORT_KINDS)}]::text[]`),
    uniqueIndex('site_visits_project_reference_unique').on(table.projectId, table.reference),
    index('site_visits_project_status_idx').on(table.projectId, table.status),
  ],
);

export const siteVisitAttendees = pgTable(
  'site_visit_attendees',
  {
    siteVisitId: uuid('site_visit_id').notNull(),
    userId: uuid('user_id').notNull(),
    attendance: text('attendance').notNull().default('invited'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    primaryKey({ name: 'site_visit_attendees_pk', columns: [table.siteVisitId, table.userId] }),
    foreignKey({ name: 'site_visit_attendees_visit_fk', columns: [table.siteVisitId], foreignColumns: [siteVisits.id] }).onDelete('restrict'),
    foreignKey({ name: 'site_visit_attendees_user_fk', columns: [table.userId], foreignColumns: [users.id] }).onDelete('restrict'),
    check('site_visit_attendees_status_check', sql`${table.attendance} IN (${sqlValueList(ATTENDANCE_STATUSES)})`),
  ],
);

// An observation is a finding. It is not a defect and not an instruction, and
// never becomes one automatically (Business Rules 4 to 6).
export const observations = pgTable(
  'observations',
  {
    id: uuidPk(),
    projectId: uuid('project_id').notNull(),
    reference: text('reference').notNull(),
    siteVisitId: uuid('site_visit_id'),
    description: text('description').notNull(),
    locationText: text('location_text'),
    disciplineId: uuid('discipline_id'),
    visibility: text('visibility').notNull().default('internal'),
    /** Where the note came from: the author's discipline, or their role when they have none (for example the clerk of works). */
    sourceKey: text('source_key'),
    recordedBy: uuid('recorded_by').notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    deletedAt: deletedAt(),
    version: versionColumn(),
  },
  (table) => [
    foreignKey({ name: 'observations_project_fk', columns: [table.projectId], foreignColumns: [projects.id] }).onDelete('restrict'),
    foreignKey({ name: 'observations_site_visit_fk', columns: [table.siteVisitId], foreignColumns: [siteVisits.id] }).onDelete('restrict'),
    foreignKey({ name: 'observations_discipline_fk', columns: [table.disciplineId], foreignColumns: [disciplines.id] }).onDelete('restrict'),
    foreignKey({ name: 'observations_recorded_by_fk', columns: [table.recordedBy], foreignColumns: [users.id] }).onDelete('restrict'),
    check('observations_visibility_check', sql`${table.visibility} IN (${sqlValueList(VISIBILITIES)})`),
    uniqueIndex('observations_project_reference_unique').on(table.projectId, table.reference),
    index('observations_project_idx').on(table.projectId),
    index('observations_site_visit_idx').on(table.siteVisitId),
  ],
);

// A suggestion is the client's view of the work, written down. It is not an observation, a defect or an instruction, and never becomes
// one automatically: the project manager accepts, notes or declines it, and an accepted one may later lead to an instruction.
export const suggestions = pgTable(
  'suggestions',
  {
    id: uuidPk(),
    projectId: uuid('project_id').notNull(),
    reference: text('reference').notNull(),
    /** Optional: a suggestion may be raised during an inspection or at any other time. */
    siteVisitId: uuid('site_visit_id'),
    description: text('description').notNull(),
    locationText: text('location_text'),
    status: text('status').notNull().default('submitted'),
    decisionReason: text('decision_reason'),
    decidedBy: uuid('decided_by'),
    decidedAt: timestamp('decided_at', { withTimezone: true }),
    /** When PLENG writes it for the client: who the client's person was. */
    onBehalfOfName: text('on_behalf_of_name'),
    visibility: text('visibility').notNull().default('all_parties'),
    recordedBy: uuid('recorded_by').notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    deletedAt: deletedAt(),
    version: versionColumn(),
  },
  (table) => [
    foreignKey({ name: 'suggestions_project_fk', columns: [table.projectId], foreignColumns: [projects.id] }).onDelete('restrict'),
    foreignKey({ name: 'suggestions_site_visit_fk', columns: [table.siteVisitId], foreignColumns: [siteVisits.id] }).onDelete('restrict'),
    foreignKey({ name: 'suggestions_decided_by_fk', columns: [table.decidedBy], foreignColumns: [users.id] }).onDelete('restrict'),
    foreignKey({ name: 'suggestions_recorded_by_fk', columns: [table.recordedBy], foreignColumns: [users.id] }).onDelete('restrict'),
    check('suggestions_status_check', sql`${table.status} IN (${sqlValueList(SUGGESTION_STATUSES)})`),
    check('suggestions_visibility_check', sql`${table.visibility} IN (${sqlValueList(VISIBILITIES)})`),
    check('suggestions_decision_check', sql`(${table.status} = 'submitted') = (${table.decidedBy} IS NULL)`),
    uniqueIndex('suggestions_project_reference_unique').on(table.projectId, table.reference),
    index('suggestions_project_idx').on(table.projectId),
    index('suggestions_site_visit_idx').on(table.siteVisitId),
  ],
);

// Once issued, the consultant's instruction text is never edited through the API
// (contractors must not change it). Only status moves, each one audited.
export const instructions = pgTable(
  'instructions',
  {
    id: uuidPk(),
    projectId: uuid('project_id').notNull(),
    reference: text('reference').notNull(),
    siteVisitId: uuid('site_visit_id'),
    observationId: uuid('observation_id'),
    /** The accepted client suggestion this instruction was written from. A link only: it changes nothing on the suggestion. */
    suggestionId: uuid('suggestion_id'),
    title: text('title').notNull(),
    body: text('body').notNull(),
    dueDate: date('due_date', { mode: 'string' }),
    status: text('status').notNull().default('draft'),
    disciplineId: uuid('discipline_id'),
    assignedProjectOrganisationId: uuid('assigned_project_organisation_id'),
    visibility: text('visibility').notNull().default('contractor'),
    /** What the instruction is for. Required when written; null only on instructions written before types existed. */
    /** An instruction issued as a follow-up to an earlier one that the contractor had already acknowledged. */
    followsInstructionId: uuid('follows_instruction_id').references((): AnyPgColumn => instructions.id),
    instructionType: text('instruction_type'),
    // How many times an issued instruction has been amended (each amendment is audited with its reason).
    amendmentCount: integer('amendment_count').notNull().default(0),
    createdBy: uuid('created_by').notNull(),
    issuedBy: uuid('issued_by'),
    issuedAt: timestamp('issued_at', tz),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    deletedAt: deletedAt(),
    version: versionColumn(),
  },
  (table) => [
    foreignKey({ name: 'instructions_project_fk', columns: [table.projectId], foreignColumns: [projects.id] }).onDelete('restrict'),
    foreignKey({ name: 'instructions_site_visit_fk', columns: [table.siteVisitId], foreignColumns: [siteVisits.id] }).onDelete('restrict'),
    foreignKey({ name: 'instructions_observation_fk', columns: [table.observationId], foreignColumns: [observations.id] }).onDelete('restrict'),
    foreignKey({ name: 'instructions_suggestion_fk', columns: [table.suggestionId], foreignColumns: [suggestions.id] }).onDelete('restrict'),
    foreignKey({ name: 'instructions_discipline_fk', columns: [table.disciplineId], foreignColumns: [disciplines.id] }).onDelete('restrict'),
    foreignKey({ name: 'instructions_assigned_org_fk', columns: [table.assignedProjectOrganisationId], foreignColumns: [projectOrganisations.id] }).onDelete('restrict'),
    foreignKey({ name: 'instructions_created_by_fk', columns: [table.createdBy], foreignColumns: [users.id] }).onDelete('restrict'),
    foreignKey({ name: 'instructions_issued_by_fk', columns: [table.issuedBy], foreignColumns: [users.id] }).onDelete('restrict'),
    check('instructions_status_check', sql`${table.status} IN (${sqlValueList(INSTRUCTION_STATUSES)})`),
    check('instructions_visibility_check', sql`${table.visibility} IN (${sqlValueList(VISIBILITIES)})`),
    check('instructions_type_check', sql`${table.instructionType} IS NULL OR ${table.instructionType} IN (${sqlValueList(INSTRUCTION_TYPES)})`),
    uniqueIndex('instructions_project_reference_unique').on(table.projectId, table.reference),
    index('instructions_project_status_idx').on(table.projectId, table.status),
    index('instructions_observation_idx').on(table.observationId),
    index('instructions_suggestion_idx').on(table.suggestionId),
    index('instructions_follows_idx').on(table.followsInstructionId),
  ],
);

// Contractor responses, clarification requests and consultant replies. They never edit the
// issued instruction; they sit beside it as an append-only conversation.
export const instructionResponses = pgTable(
  'instruction_responses',
  {
    id: uuidPk(),
    instructionId: uuid('instruction_id').notNull(),
    projectId: uuid('project_id').notNull(),
    kind: text('kind').notNull(),
    body: text('body').notNull(),
    authorUserId: uuid('author_user_id').notNull(),
    /** Set when PLENG wrote this down for the contractor (a call, a message, a visit): who recorded it, how, and when it was said. */
    recordedBy: uuid('recorded_by'),
    recordedMethod: text('recorded_method'),
    happenedAt: timestamp('happened_at', { withTimezone: true, mode: 'date' }),
    createdAt: createdAt(),
  },
  (table) => [
    foreignKey({ name: 'instruction_responses_instruction_fk', columns: [table.instructionId], foreignColumns: [instructions.id] }).onDelete('restrict'),
    foreignKey({ name: 'instruction_responses_project_fk', columns: [table.projectId], foreignColumns: [projects.id] }).onDelete('restrict'),
    foreignKey({ name: 'instruction_responses_author_fk', columns: [table.authorUserId], foreignColumns: [users.id] }).onDelete('restrict'),
    foreignKey({ name: 'instruction_responses_recorded_by_fk', columns: [table.recordedBy], foreignColumns: [users.id] }).onDelete('restrict'),
    check('instruction_responses_recorded_method_check', sql`${table.recordedMethod} IS NULL OR ${table.recordedMethod} IN (${sqlValueList(RECORD_METHODS)})`),
    check('instruction_responses_kind_check', sql`${table.kind} IN (${sqlValueList(RESPONSE_KINDS)})`),
    index('instruction_responses_instruction_idx').on(table.instructionId, table.createdAt),
  ],
);
