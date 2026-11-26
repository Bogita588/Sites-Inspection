import { sql } from 'drizzle-orm';
import { boolean, check, foreignKey, index, numeric, pgSequence, pgTable, text, timestamp, date, uniqueIndex, uuid } from 'drizzle-orm/pg-core';

/** No longer used: a project's reference (its Project ID, e.g. MF-02-24) is typed by the person who creates it. Kept so the migration history stays valid. */
export const projectReferenceSeq = pgSequence('project_reference_seq');
import { PROJECT_LIFECYCLE_PHASES, PROJECT_STATUSES, PROJECT_ORGANISATION_ROLES, PROJECT_MEMBER_STATUSES, EMAIL_DELIVERY_MODES } from '../../shared/constants/database.js';
import { organisations } from './organisations.js';
import { users } from './users.js';
import { roles } from './access-control.js';
import { disciplines } from './disciplines.js';
import { createdAt, deletedAt, updatedAt, sqlValueList, uuidPk, versionColumn } from './_helpers.js';

export const projects = pgTable('projects', {
    id: uuidPk(), reference: text('reference').notNull(), name: text('name').notNull(),
    // The project's name as a web address (kilimani-primary-school). Changes when the project is renamed; the old one is kept in project_slug_history.
    slug: text('slug').notNull(), description: text('description'), locationText: text('location_text'), beneficiary: text('beneficiary'),
    lifecyclePhase: text('lifecycle_phase').notNull().default('design_stage'), status: text('status').notNull().default('active'),
    // From the company's project list: the county, the client's own phase or batch ("10", "Western cluster"), and the planning budget in KES.
    county: text('county'), clientPhase: text('client_phase'), budget: numeric('budget', { precision: 16, scale: 2 }),
    plannedStartDate: date('planned_start_date', { mode: 'string' }), plannedEndDate: date('planned_end_date', { mode: 'string' }),
    // Alerts about stuck or late work: switched off for the project, or paused until a day (a site shutdown), inclusive.
    alertsEnabled: boolean('alerts_enabled').notNull().default(true), alertsPausedUntil: date('alerts_paused_until', { mode: 'string' }),
    // The project manager's email switches: the closing email to the contractor's people (on) and to the client side (off until chosen),
    // and the email to the team when an inspection is scheduled, moved or cancelled (on).
    emailClosingContractor: boolean('email_closing_contractor').notNull().default(true), emailClosingClient: boolean('email_closing_client').notNull().default(false),
    emailScheduled: boolean('email_scheduled').notNull().default(true),
    // The optional sections of the clerk of works' weekly report that the project manager has switched on (see progress/report-template.ts).
    reportSections: text('report_sections').array().notNull().default(sql`'{}'::text[]`),
    createdAt: createdAt(), updatedAt: updatedAt(), deletedAt: deletedAt(), version: versionColumn(),
  },
  (table) => [
    uniqueIndex('projects_reference_unique').on(table.reference),
    uniqueIndex('projects_slug_unique').on(table.slug),
    check('projects_lifecycle_phase_check', sql`${table.lifecyclePhase} IN (${sqlValueList(PROJECT_LIFECYCLE_PHASES)})`),
    check('projects_status_check', sql`${table.status} IN (${sqlValueList(PROJECT_STATUSES)})`),
    // Project IDs are stored in capitals, so MF-02-24 and mf-02-24 can never both exist.
    check('projects_reference_format_check', sql`${table.reference} = upper(btrim(${table.reference})) AND length(${table.reference}) BETWEEN 2 AND 40`),
    check('projects_budget_check', sql`${table.budget} IS NULL OR ${table.budget} >= 0`),
    check('projects_planned_dates_check', sql`${table.plannedStartDate} IS NULL OR ${table.plannedEndDate} IS NULL OR ${table.plannedEndDate} >= ${table.plannedStartDate}`),
  ]);

/**
 * Every phase a project has been in, newest last. The project's own lifecycle_phase is the current one; this is how it got there.
 * from_phase is empty for the first row. changed_by is empty only for rows written by a migration.
 */
export const projectPhaseHistory = pgTable(
  'project_phase_history',
  {
    id: uuidPk(),
    projectId: uuid('project_id').notNull(),
    fromPhase: text('from_phase'),
    toPhase: text('to_phase').notNull(),
    /** The day the new phase really began (may be earlier than the day it was recorded, never in the future). */
    effectiveDate: date('effective_date', { mode: 'string' }).notNull(),
    note: text('note'),
    changedBy: uuid('changed_by'),
    createdAt: createdAt(),
  },
  (table) => [
    foreignKey({ name: 'project_phase_history_project_fk', columns: [table.projectId], foreignColumns: [projects.id] }).onDelete('restrict'),
    foreignKey({ name: 'project_phase_history_changed_by_fk', columns: [table.changedBy], foreignColumns: [users.id] }).onDelete('restrict'),
    check('project_phase_history_to_phase_check', sql`${table.toPhase} IN (${sqlValueList(PROJECT_LIFECYCLE_PHASES)})`),
    check('project_phase_history_from_phase_check', sql`${table.fromPhase} IS NULL OR ${table.fromPhase} IN (${sqlValueList(PROJECT_LIFECYCLE_PHASES)})`),
    index('project_phase_history_project_idx').on(table.projectId, table.createdAt),
  ],
);

/** Addresses a project used to have, so a bookmark or a link in an old email still finds it after a rename. */
export const projectSlugHistory = pgTable(
  'project_slug_history',
  {
    slug: text('slug').primaryKey(),
    projectId: uuid('project_id').notNull(),
    createdAt: createdAt(),
  },
  (table) => [foreignKey({ name: 'project_slug_history_project_fk', columns: [table.projectId], foreignColumns: [projects.id] }).onDelete('restrict')],
);

export const projectOrganisations = pgTable('project_organisations', {
    id: uuidPk(), projectId: uuid('project_id').notNull(), organisationId: uuid('organisation_id').notNull(), projectRole: text('project_role').notNull(),
    createdAt: createdAt(), updatedAt: updatedAt(), deletedAt: deletedAt(), version: versionColumn(),
  },
  (table) => [
    foreignKey({ name: 'project_organisations_project_fk', columns: [table.projectId], foreignColumns: [projects.id] }).onDelete('restrict'),
    foreignKey({ name: 'project_organisations_organisation_fk', columns: [table.organisationId], foreignColumns: [organisations.id] }).onDelete('restrict'),
    check('project_organisations_role_check', sql`${table.projectRole} IN (${sqlValueList(PROJECT_ORGANISATION_ROLES)})`),
    uniqueIndex('project_organisations_project_org_role_unique').on(table.projectId, table.organisationId, table.projectRole),
    index('project_organisations_organisation_idx').on(table.organisationId),
  ]);

export const projectMembers = pgTable('project_members', {
    id: uuidPk(), projectId: uuid('project_id').notNull(), userId: uuid('user_id').notNull(), roleId: uuid('role_id').notNull(),
    roleScope: text('role_scope').notNull().default('project'), disciplineId: uuid('discipline_id'), projectOrganisationId: uuid('project_organisation_id').notNull(),
    status: text('status').notNull().default('active'), emailDelivery: text('email_delivery').notNull().default('receives'), startedAt: timestamp('started_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
    endedAt: timestamp('ended_at', { withTimezone: true, mode: 'date' }), createdAt: createdAt(), updatedAt: updatedAt(), deletedAt: deletedAt(), version: versionColumn(),
  },
  (table) => [
    foreignKey({ name: 'project_members_project_fk', columns: [table.projectId], foreignColumns: [projects.id] }).onDelete('restrict'),
    foreignKey({ name: 'project_members_user_fk', columns: [table.userId], foreignColumns: [users.id] }).onDelete('restrict'),
    foreignKey({ name: 'project_members_role_scope_fk', columns: [table.roleId, table.roleScope], foreignColumns: [roles.id, roles.scope] }).onDelete('restrict'),
    check('project_members_role_scope_check', sql`${table.roleScope} = 'project'`),
    foreignKey({ name: 'project_members_discipline_fk', columns: [table.disciplineId], foreignColumns: [disciplines.id] }).onDelete('restrict'),
    foreignKey({ name: 'project_members_project_organisation_fk', columns: [table.projectOrganisationId], foreignColumns: [projectOrganisations.id] }).onDelete('restrict'),
    check('project_members_email_delivery_check', sql`${table.emailDelivery} IN (${sqlValueList(EMAIL_DELIVERY_MODES)})`),
    check('project_members_status_check', sql`${table.status} IN (${sqlValueList(PROJECT_MEMBER_STATUSES)})`),
    check('project_members_ended_at_check', sql`(${table.status} = 'active' AND ${table.endedAt} IS NULL) OR (${table.status} = 'ended' AND ${table.endedAt} IS NOT NULL)`),
    uniqueIndex('project_members_project_user_role_unique').on(table.projectId, table.userId, table.roleId),
    index('project_members_user_project_idx').on(table.userId, table.projectId),
    index('project_members_project_idx').on(table.projectId),
  ]);
