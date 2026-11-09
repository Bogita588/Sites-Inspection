import { sql } from 'drizzle-orm';
import {
  check,
  foreignKey,
  index,
  pgTable,
  text,
  timestamp,
  date,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import {
  PROJECT_LIFECYCLE_PHASES,
  PROJECT_STATUSES,
  PROJECT_ORGANISATION_ROLES,
  PROJECT_MEMBER_STATUSES,
} from '../../shared/constants/database.js';
import { organisations } from './organisations.js';
import { users } from './users.js';
import { roles } from './access-control.js';
import { disciplines } from './disciplines.js';
import {
  createdAt,
  deletedAt,
  updatedAt,
  sqlValueList,
  uuidPk,
  versionColumn,
} from './_helpers.js';

export const projects = pgTable(
  'projects',
  {
    id: uuidPk(),
    reference: text('reference').notNull(),
    name: text('name').notNull(),
    description: text('description'),
    locationText: text('location_text'),
    lifecyclePhase: text('lifecycle_phase').notNull().default('scoping'),
    status: text('status').notNull().default('active'),
    plannedStartDate: date('planned_start_date', { mode: 'string' }),
    plannedEndDate: date('planned_end_date', { mode: 'string' }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    deletedAt: deletedAt(),
    version: versionColumn(),
  },
  (table) => [
    uniqueIndex('projects_reference_unique').on(table.reference),
    check(
      'projects_lifecycle_phase_check',
      sql`${table.lifecyclePhase} IN (${sqlValueList(PROJECT_LIFECYCLE_PHASES)})`,
    ),
    check('projects_status_check', sql`${table.status} IN (${sqlValueList(PROJECT_STATUSES)})`),
    check(
      'projects_planned_dates_check',
      sql`${table.plannedStartDate} IS NULL OR ${table.plannedEndDate} IS NULL OR ${table.plannedEndDate} >= ${table.plannedStartDate}`,
    ),
  ],
);

export const projectOrganisations = pgTable(
  'project_organisations',
  {
    id: uuidPk(),
    projectId: uuid('project_id').notNull(),
    organisationId: uuid('organisation_id').notNull(),
    projectRole: text('project_role').notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    deletedAt: deletedAt(),
    version: versionColumn(),
  },
  (table) => [
    foreignKey({
      name: 'project_organisations_project_fk',
      columns: [table.projectId],
      foreignColumns: [projects.id],
    }).onDelete('restrict'),
    foreignKey({
      name: 'project_organisations_organisation_fk',
      columns: [table.organisationId],
      foreignColumns: [organisations.id],
    }).onDelete('restrict'),
    check(
      'project_organisations_role_check',
      sql`${table.projectRole} IN (${sqlValueList(PROJECT_ORGANISATION_ROLES)})`,
    ),
    uniqueIndex('project_organisations_project_org_role_unique').on(
      table.projectId,
      table.organisationId,
      table.projectRole,
    ),
    index('project_organisations_organisation_idx').on(table.organisationId),
  ],
);

// Project membership is NOT site visit attendance. Attendance will be modelled
// separately with site visits.
//
// Invariant enforced in the service layer later (not by the database): the
// member user's organisation_id must equal the organisation_id of the
// referenced project_organisations row.
export const projectMembers = pgTable(
  'project_members',
  {
    id: uuidPk(),
    projectId: uuid('project_id').notNull(),
    userId: uuid('user_id').notNull(),
    roleId: uuid('role_id').notNull(),
    // Fixed to 'project'. Used with role_id in a composite FK so a
    // system-scoped role cannot be assigned on a project.
    roleScope: text('role_scope').notNull().default('project'),
    // Discipline the member acts in ON THIS PROJECT.
    disciplineId: uuid('discipline_id'),
    projectOrganisationId: uuid('project_organisation_id').notNull(),
    status: text('status').notNull().default('active'),
    startedAt: timestamp('started_at', {
      withTimezone: true,
      mode: 'date',
    })
      .notNull()
      .defaultNow(),
    endedAt: timestamp('ended_at', {
      withTimezone: true,
      mode: 'date',
    }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    deletedAt: deletedAt(),
    version: versionColumn(),
  },
  (table) => [
    foreignKey({
      name: 'project_members_project_fk',
      columns: [table.projectId],
      foreignColumns: [projects.id],
    }).onDelete('restrict'),
    foreignKey({
      name: 'project_members_user_fk',
      columns: [table.userId],
      foreignColumns: [users.id],
    }).onDelete('restrict'),
    foreignKey({
      name: 'project_members_role_scope_fk',
      columns: [table.roleId, table.roleScope],
      foreignColumns: [roles.id, roles.scope],
    }).onDelete('restrict'),
    check('project_members_role_scope_check', sql`${table.roleScope} = 'project'`),
    foreignKey({
      name: 'project_members_discipline_fk',
      columns: [table.disciplineId],
      foreignColumns: [disciplines.id],
    }).onDelete('restrict'),
    foreignKey({
      name: 'project_members_project_organisation_fk',
      columns: [table.projectOrganisationId],
      foreignColumns: [projectOrganisations.id],
    }).onDelete('restrict'),
    check(
      'project_members_status_check',
      sql`${table.status} IN (${sqlValueList(PROJECT_MEMBER_STATUSES)})`,
    ),
    check(
      'project_members_ended_at_check',
      sql`(${table.status} = 'active' AND ${table.endedAt} IS NULL) OR (${table.status} = 'ended' AND ${table.endedAt} IS NOT NULL)`,
    ),
    uniqueIndex('project_members_project_user_role_unique').on(
      table.projectId,
      table.userId,
      table.roleId,
    ),
    index('project_members_user_project_idx').on(table.userId, table.projectId),
    index('project_members_project_idx').on(table.projectId),
  ],
);
