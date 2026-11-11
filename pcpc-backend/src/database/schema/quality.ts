import { sql } from 'drizzle-orm';
import { boolean, check, date, foreignKey, index, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { DEFECT_SEVERITIES, DEFECT_STATUSES, RECORD_CATEGORIES, VISIBILITIES } from '../../shared/constants/database.js';
import { disciplines } from './disciplines.js';
import { projectOrganisations, projects } from './projects.js';
import { instructions, observations, siteVisits } from './site-operations.js';
import { users } from './users.js';
import { createdAt, deletedAt, sqlValueList, updatedAt, uuidPk, versionColumn } from './_helpers.js';

// A defect describes the problem. An instruction says what to do about it. They are
// separate records with their own lifecycles, joined only by defect_instruction_links.
export const defects = pgTable(
  'defects',
  {
    id: uuidPk(),
    projectId: uuid('project_id').notNull(),
    reference: text('reference').notNull(),
    title: text('title').notNull(),
    description: text('description').notNull(),
    locationText: text('location_text'),
    disciplineId: uuid('discipline_id'),
    severity: text('severity').notNull().default('medium'),
    status: text('status').notNull().default('open'),
    visibility: text('visibility').notNull().default('contractor'),
    category: text('category').notNull().default('general'),
    affectsBoq: boolean('affects_boq').notNull().default(false),
    siteVisitId: uuid('site_visit_id'),
    observationId: uuid('observation_id'),
    assignedProjectOrganisationId: uuid('assigned_project_organisation_id'),
    assignedToUserId: uuid('assigned_to_user_id'),
    dueDate: date('due_date', { mode: 'string' }),
    identifiedBy: uuid('identified_by').notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    deletedAt: deletedAt(),
    version: versionColumn(),
  },
  (table) => [
    foreignKey({ name: 'defects_project_fk', columns: [table.projectId], foreignColumns: [projects.id] }).onDelete('restrict'),
    foreignKey({ name: 'defects_discipline_fk', columns: [table.disciplineId], foreignColumns: [disciplines.id] }).onDelete('restrict'),
    foreignKey({ name: 'defects_site_visit_fk', columns: [table.siteVisitId], foreignColumns: [siteVisits.id] }).onDelete('restrict'),
    foreignKey({ name: 'defects_observation_fk', columns: [table.observationId], foreignColumns: [observations.id] }).onDelete('restrict'),
    foreignKey({ name: 'defects_assigned_org_fk', columns: [table.assignedProjectOrganisationId], foreignColumns: [projectOrganisations.id] }).onDelete('restrict'),
    foreignKey({ name: 'defects_assigned_user_fk', columns: [table.assignedToUserId], foreignColumns: [users.id] }).onDelete('restrict'),
    foreignKey({ name: 'defects_identified_by_fk', columns: [table.identifiedBy], foreignColumns: [users.id] }).onDelete('restrict'),
    check('defects_severity_check', sql`${table.severity} IN (${sqlValueList(DEFECT_SEVERITIES)})`),
    check('defects_status_check', sql`${table.status} IN (${sqlValueList(DEFECT_STATUSES)})`),
    check('defects_visibility_check', sql`${table.visibility} IN (${sqlValueList(VISIBILITIES)})`),
    check('defects_category_check', sql`${table.category} IN (${sqlValueList(RECORD_CATEGORIES)})`),
    uniqueIndex('defects_project_reference_unique').on(table.projectId, table.reference),
    index('defects_project_status_idx').on(table.projectId, table.status),
  ],
);

// Many-to-many (Engineering Rule 8). Closing one side never closes the other.
export const defectInstructionLinks = pgTable(
  'defect_instruction_links',
  {
    defectId: uuid('defect_id').notNull(),
    instructionId: uuid('instruction_id').notNull(),
    createdBy: uuid('created_by').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ name: 'defect_instruction_links_pk', columns: [table.defectId, table.instructionId] }),
    foreignKey({ name: 'defect_instruction_links_defect_fk', columns: [table.defectId], foreignColumns: [defects.id] }).onDelete('restrict'),
    foreignKey({ name: 'defect_instruction_links_instruction_fk', columns: [table.instructionId], foreignColumns: [instructions.id] }).onDelete('restrict'),
    foreignKey({ name: 'defect_instruction_links_created_by_fk', columns: [table.createdBy], foreignColumns: [users.id] }).onDelete('restrict'),
    index('defect_instruction_links_instruction_idx').on(table.instructionId),
  ],
);
