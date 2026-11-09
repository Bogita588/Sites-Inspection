import { sql } from 'drizzle-orm';
import { check, date, foreignKey, index, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import {
  ATTENDANCE_STATUSES,
  MEETING_ITEM_KINDS,
  MEETING_ITEM_STATUSES,
  MEETING_STATUSES,
  MEETING_TYPES,
  VISIBILITIES,
} from '../../shared/constants/database.js';
import { projects } from './projects.js';
import { instructions } from './site-operations.js';
import { users } from './users.js';
import { createdAt, deletedAt, sqlValueList, updatedAt, uuidPk, versionColumn } from './_helpers.js';

const tz = { withTimezone: true, mode: 'date' } as const;

export const meetings = pgTable(
  'meetings',
  {
    id: uuidPk(),
    projectId: uuid('project_id').notNull(),
    reference: text('reference').notNull(),
    meetingType: text('meeting_type').notNull(),
    title: text('title').notNull(),
    scheduledAt: timestamp('scheduled_at', tz).notNull(),
    locationText: text('location_text'),
    chairUserId: uuid('chair_user_id'),
    agenda: text('agenda'),
    minutes: text('minutes'),
    status: text('status').notNull().default('scheduled'),
    visibility: text('visibility').notNull().default('contractor'),
    createdBy: uuid('created_by').notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    deletedAt: deletedAt(),
    version: versionColumn(),
  },
  (table) => [
    foreignKey({ name: 'meetings_project_fk', columns: [table.projectId], foreignColumns: [projects.id] }).onDelete('restrict'),
    foreignKey({ name: 'meetings_chair_fk', columns: [table.chairUserId], foreignColumns: [users.id] }).onDelete('restrict'),
    foreignKey({ name: 'meetings_created_by_fk', columns: [table.createdBy], foreignColumns: [users.id] }).onDelete('restrict'),
    check('meetings_type_check', sql`${table.meetingType} IN (${sqlValueList(MEETING_TYPES)})`),
    check('meetings_status_check', sql`${table.status} IN (${sqlValueList(MEETING_STATUSES)})`),
    check('meetings_visibility_check', sql`${table.visibility} IN (${sqlValueList(VISIBILITIES)})`),
    uniqueIndex('meetings_project_reference_unique').on(table.projectId, table.reference),
    index('meetings_project_status_idx').on(table.projectId, table.status),
  ],
);

export const meetingAttendees = pgTable(
  'meeting_attendees',
  {
    meetingId: uuid('meeting_id').notNull(),
    userId: uuid('user_id').notNull(),
    attendance: text('attendance').notNull().default('invited'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    primaryKey({ name: 'meeting_attendees_pk', columns: [table.meetingId, table.userId] }),
    foreignKey({ name: 'meeting_attendees_meeting_fk', columns: [table.meetingId], foreignColumns: [meetings.id] }).onDelete('restrict'),
    foreignKey({ name: 'meeting_attendees_user_fk', columns: [table.userId], foreignColumns: [users.id] }).onDelete('restrict'),
    check('meeting_attendees_status_check', sql`${table.attendance} IN (${sqlValueList(ATTENDANCE_STATUSES)})`),
  ],
);

// Decisions and action items. A decision never becomes an instruction or variation on its own
// (Business Rule, section 14.5). linked_instruction_id only records a formal instruction that
// someone issued separately.
export const meetingItems = pgTable(
  'meeting_items',
  {
    id: uuidPk(),
    meetingId: uuid('meeting_id').notNull(),
    projectId: uuid('project_id').notNull(),
    kind: text('kind').notNull(),
    description: text('description').notNull(),
    ownerUserId: uuid('owner_user_id'),
    dueDate: date('due_date', { mode: 'string' }),
    status: text('status').notNull(),
    linkedInstructionId: uuid('linked_instruction_id'),
    completedAt: timestamp('completed_at', tz),
    createdBy: uuid('created_by').notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    version: versionColumn(),
  },
  (table) => [
    foreignKey({ name: 'meeting_items_meeting_fk', columns: [table.meetingId], foreignColumns: [meetings.id] }).onDelete('restrict'),
    foreignKey({ name: 'meeting_items_project_fk', columns: [table.projectId], foreignColumns: [projects.id] }).onDelete('restrict'),
    foreignKey({ name: 'meeting_items_owner_fk', columns: [table.ownerUserId], foreignColumns: [users.id] }).onDelete('restrict'),
    foreignKey({ name: 'meeting_items_instruction_fk', columns: [table.linkedInstructionId], foreignColumns: [instructions.id] }).onDelete('restrict'),
    foreignKey({ name: 'meeting_items_created_by_fk', columns: [table.createdBy], foreignColumns: [users.id] }).onDelete('restrict'),
    check('meeting_items_kind_check', sql`${table.kind} IN (${sqlValueList(MEETING_ITEM_KINDS)})`),
    check('meeting_items_status_check', sql`${table.status} IN (${sqlValueList(MEETING_ITEM_STATUSES)})`),
    check(
      'meeting_items_kind_status_check',
      sql`(${table.kind} = 'decision' AND ${table.status} = 'recorded') OR (${table.kind} = 'action' AND ${table.status} IN ('open', 'done', 'cancelled'))`,
    ),
    index('meeting_items_meeting_idx').on(table.meetingId),
    index('meeting_items_project_status_idx').on(table.projectId, table.kind, table.status),
  ],
);
