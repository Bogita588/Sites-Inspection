import { sql } from 'drizzle-orm';
import {
  check,
  foreignKey,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { ASSIGNABLE_PROJECT_ROLE_KEYS, USER_STATUSES } from '../../shared/constants/database.js';
import { disciplines } from './disciplines.js';
import { organisations } from './organisations.js';
import {
  createdAt,
  deletedAt,
  updatedAt,
  sqlValueList,
  uuidPk,
  versionColumn,
} from './_helpers.js';

export const users = pgTable(
  'users',
  {
    id: uuidPk(),
    organisationId: uuid('organisation_id').notNull(),
    email: text('email').notNull(),
    passwordHash: text('password_hash'),
    fullName: text('full_name').notNull(),
    phone: text('phone'),
    jobTitle: text('job_title'),
    primaryDisciplineId: uuid('primary_discipline_id'),
    usualRoleKey: text('usual_role_key'),
    status: text('status').notNull().default('invited'),
    lastLoginAt: timestamp('last_login_at', {
      withTimezone: true,
      mode: 'date',
    }),
    failedLoginCount: integer('failed_login_count').notNull().default(0),
    lockedUntil: timestamp('locked_until', {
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
      name: 'users_organisation_id_fk',
      columns: [table.organisationId],
      foreignColumns: [organisations.id],
    }).onDelete('restrict'),
    foreignKey({
      name: 'users_primary_discipline_id_fk',
      columns: [table.primaryDisciplineId],
      foreignColumns: [disciplines.id],
    }).onDelete('restrict'),
    check('users_status_check', sql`${table.status} IN (${sqlValueList(USER_STATUSES)})`),
    check('users_usual_role_key_check', sql`${table.usualRoleKey} IS NULL OR ${table.usualRoleKey} IN (${sqlValueList(ASSIGNABLE_PROJECT_ROLE_KEYS)})`),
    check('users_job_title_check', sql`${table.jobTitle} IS NULL OR char_length(${table.jobTitle}) BETWEEN 1 AND 80`),
    check('users_failed_login_count_check', sql`${table.failedLoginCount} >= 0`),
    uniqueIndex('users_email_active_unique')
      .on(sql`lower(${table.email})`)
      .where(sql`${table.deletedAt} IS NULL`),
    index('users_organisation_id_idx').on(table.organisationId),
  ],
);
