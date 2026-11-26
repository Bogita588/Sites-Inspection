import { sql } from 'drizzle-orm';
import { check, date, foreignKey, index, integer, jsonb, numeric, pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import {
  EXTENSION_STATUSES,
  REPORT_KINDS,
  REPORT_REQUEST_ROLES,
  REPORT_REQUEST_STATUSES,
  PROGRESS_REPORT_STATUSES,
  PROJECT_ORGANISATION_ROLES,
  RECOMMENDATION_STANCES,
  VISIBILITIES,
} from '../../shared/constants/database.js';
import { projects } from './projects.js';
import { users } from './users.js';
import { createdAt, deletedAt, sqlValueList, updatedAt, uuidPk, versionColumn } from './_helpers.js';

// The project manager asks for a report. Open until the author sends the report (submitted), or says there is none for the period
// (skipped, with a reason). Overdue is worked out from the due date, never stored. Nothing here creates or submits a report.
export const reportRequests = pgTable(
  'report_requests',
  {
    id: uuidPk(),
    projectId: uuid('project_id').notNull(),
    requestedFromRole: text('requested_from_role').notNull(),
    kind: text('kind').notNull(),
    periodStart: date('period_start', { mode: 'string' }).notNull(),
    periodEnd: date('period_end', { mode: 'string' }).notNull(),
    dueDate: date('due_date', { mode: 'string' }).notNull(),
    note: text('note'),
    status: text('status').notNull().default('open'),
    skipReason: text('skip_reason'),
    decidedBy: uuid('decided_by'),
    decidedAt: timestamp('decided_at', { withTimezone: true, mode: 'date' }),
    createdBy: uuid('created_by').notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    version: versionColumn(),
  },
  (table) => [
    foreignKey({ name: 'report_requests_project_fk', columns: [table.projectId], foreignColumns: [projects.id] }).onDelete('restrict'),
    foreignKey({ name: 'report_requests_created_by_fk', columns: [table.createdBy], foreignColumns: [users.id] }).onDelete('restrict'),
    foreignKey({ name: 'report_requests_decided_by_fk', columns: [table.decidedBy], foreignColumns: [users.id] }).onDelete('restrict'),
    index('report_requests_project_status_idx').on(table.projectId, table.status),
    check('report_requests_role_check', sql`${table.requestedFromRole} IN (${sqlValueList(REPORT_REQUEST_ROLES)})`),
    check('report_requests_kind_check', sql`${table.kind} IN (${sqlValueList(REPORT_KINDS)})`),
    check('report_requests_status_check', sql`${table.status} IN (${sqlValueList(REPORT_REQUEST_STATUSES)})`),
    check('report_requests_period_check', sql`${table.periodEnd} >= ${table.periodStart}`),
    check('report_requests_skip_check', sql`${table.status} <> 'skipped' OR length(btrim(coalesce(${table.skipReason}, ''))) >= 3`),
  ],
);

// A field report: what was done in a period, and how far along the work is. The submitter's percentage is kept as REPORTED; the
// project manager's own is kept beside it as VERIFIED. Neither ever overwrites the other.
export const progressReports = pgTable(
  'progress_reports',
  {
    id: uuidPk(),
    projectId: uuid('project_id').notNull(),
    reference: text('reference').notNull(),
    /** The kind of organisation the author belongs to on this project. It decides who sees the report before it is signed off. */
    authorOrganisationRole: text('author_organisation_role').notNull(),
    periodStart: date('period_start', { mode: 'string' }).notNull(),
    periodEnd: date('period_end', { mode: 'string' }).notNull(),
    /** The request this report answers, when it was asked for. Reports nobody asked for have none. */
    requestId: uuid('request_id'),
    narrative: text('narrative').notNull().default(''),
    reportedPercent: numeric('reported_percent', { precision: 5, scale: 2 }),
    /** Optional breakdown: [{ name, percent }]. */
    workItems: jsonb('work_items').notNull().default(sql`'[]'::jsonb`),
    delaysConstraints: text('delays_constraints'),
    /** The structured weekly report (clerk of works). Null for the older free-text reports, which keep their old view. */
    templateVersion: integer('template_version'),
    /** { sections: { <key>: data }, saved: [<key>] } for the template version above. */
    content: jsonb('content').notNull().default(sql`'{}'::jsonb`),
    weekNumber: integer('week_number'),
    documentNumber: text('document_number'),
    status: text('status').notNull().default('draft'),
    /** An audience, like every other record. Before sign-off the client is never in it. */
    visibility: text('visibility').notNull(),
    verifiedPercent: numeric('verified_percent', { precision: 5, scale: 2 }),
    /** Why the verified figure differs from the reported one. */
    verificationReason: text('verification_reason'),
    /** Why a report was returned. */
    decisionReason: text('decision_reason'),
    decidedBy: uuid('decided_by'),
    decidedAt: timestamp('decided_at', { withTimezone: true, mode: 'date' }),
    submittedAt: timestamp('submitted_at', { withTimezone: true, mode: 'date' }),
    createdBy: uuid('created_by').notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    deletedAt: deletedAt(),
    version: versionColumn(),
  },
  (table) => [
    foreignKey({ name: 'progress_reports_project_fk', columns: [table.projectId], foreignColumns: [projects.id] }).onDelete('restrict'),
    foreignKey({ name: 'progress_reports_created_by_fk', columns: [table.createdBy], foreignColumns: [users.id] }).onDelete('restrict'),
    foreignKey({ name: 'progress_reports_request_fk', columns: [table.requestId], foreignColumns: [reportRequests.id] }).onDelete('restrict'),
    foreignKey({ name: 'progress_reports_decided_by_fk', columns: [table.decidedBy], foreignColumns: [users.id] }).onDelete('restrict'),
    uniqueIndex('progress_reports_project_reference_unique').on(table.projectId, table.reference),
    index('progress_reports_project_status_idx').on(table.projectId, table.status),
    check('progress_reports_status_check', sql`${table.status} IN (${sqlValueList(PROGRESS_REPORT_STATUSES)})`),
    check('progress_reports_visibility_check', sql`${table.visibility} IN (${sqlValueList(VISIBILITIES)})`),
    check('progress_reports_author_role_check', sql`${table.authorOrganisationRole} IN (${sqlValueList(PROJECT_ORGANISATION_ROLES)})`),
    check('progress_reports_period_check', sql`${table.periodEnd} >= ${table.periodStart}`),
    check('progress_reports_reported_percent_check', sql`${table.reportedPercent} IS NULL OR (${table.reportedPercent} >= 0 AND ${table.reportedPercent} <= 100)`),
    check('progress_reports_verified_percent_check', sql`${table.verifiedPercent} IS NULL OR (${table.verifiedPercent} >= 0 AND ${table.verifiedPercent} <= 100)`),
    // A report that has been sent always carries its percentage; a signed-off one always carries the verified figure and who decided.
    check('progress_reports_sent_percent_check', sql`${table.status} IN ('draft', 'returned') OR ${table.reportedPercent} IS NOT NULL`),
    check('progress_reports_signed_off_check', sql`${table.status} <> 'signed_off' OR (${table.verifiedPercent} IS NOT NULL AND ${table.decidedBy} IS NOT NULL AND ${table.decidedAt} IS NOT NULL)`),
  ],
);

// A consultant's view on a submitted report. Advice only: it never changes the report's status.
export const progressRecommendations = pgTable(
  'progress_recommendations',
  {
    id: uuidPk(),
    projectId: uuid('project_id').notNull(),
    reportId: uuid('report_id').notNull(),
    userId: uuid('user_id').notNull(),
    stance: text('stance').notNull(),
    comment: text('comment'),
    createdAt: createdAt(),
  },
  (table) => [
    foreignKey({ name: 'progress_recommendations_project_fk', columns: [table.projectId], foreignColumns: [projects.id] }).onDelete('restrict'),
    foreignKey({ name: 'progress_recommendations_report_fk', columns: [table.reportId], foreignColumns: [progressReports.id] }).onDelete('restrict'),
    foreignKey({ name: 'progress_recommendations_user_fk', columns: [table.userId], foreignColumns: [users.id] }).onDelete('restrict'),
    index('progress_recommendations_report_idx').on(table.reportId),
    check('progress_recommendations_stance_check', sql`${table.stance} IN (${sqlValueList(RECOMMENDATION_STANCES)})`),
    // A query without a reason is no use to anyone.
    check('progress_recommendations_query_comment_check', sql`${table.stance} <> 'query' OR length(btrim(coalesce(${table.comment}, ''))) >= 3`),
  ],
);

// A request for more time. The project's original end date is never overwritten: a granted request adds days on top of it.
export const extensionRequests = pgTable(
  'extension_requests',
  {
    id: uuidPk(),
    projectId: uuid('project_id').notNull(),
    reference: text('reference').notNull(),
    requestedBy: uuid('requested_by').notNull(),
    requestedDays: integer('requested_days').notNull(),
    reason: text('reason').notNull(),
    status: text('status').notNull().default('requested'),
    visibility: text('visibility').notNull().default('contractor'),
    /** What the project manager granted, which may differ from what was asked. */
    grantedDays: integer('granted_days'),
    decisionReason: text('decision_reason'),
    decidedBy: uuid('decided_by'),
    decidedAt: timestamp('decided_at', { withTimezone: true, mode: 'date' }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    deletedAt: deletedAt(),
    version: versionColumn(),
  },
  (table) => [
    foreignKey({ name: 'extension_requests_project_fk', columns: [table.projectId], foreignColumns: [projects.id] }).onDelete('restrict'),
    foreignKey({ name: 'extension_requests_requested_by_fk', columns: [table.requestedBy], foreignColumns: [users.id] }).onDelete('restrict'),
    foreignKey({ name: 'extension_requests_decided_by_fk', columns: [table.decidedBy], foreignColumns: [users.id] }).onDelete('restrict'),
    uniqueIndex('extension_requests_project_reference_unique').on(table.projectId, table.reference),
    index('extension_requests_project_status_idx').on(table.projectId, table.status),
    check('extension_requests_status_check', sql`${table.status} IN (${sqlValueList(EXTENSION_STATUSES)})`),
    check('extension_requests_visibility_check', sql`${table.visibility} IN (${sqlValueList(VISIBILITIES)})`),
    check('extension_requests_requested_days_check', sql`${table.requestedDays} BETWEEN 1 AND 730`),
    check('extension_requests_granted_days_check', sql`(${table.status} = 'granted' AND ${table.grantedDays} BETWEEN 1 AND 730) OR (${table.status} <> 'granted' AND ${table.grantedDays} IS NULL)`),
    check('extension_requests_decided_check', sql`${table.status} IN ('requested', 'withdrawn') OR (${table.decidedBy} IS NOT NULL AND ${table.decidedAt} IS NOT NULL)`),
  ],
);
