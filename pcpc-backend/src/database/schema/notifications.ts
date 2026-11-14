import { sql } from 'drizzle-orm';
import { check, foreignKey, index, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { NOTIFICATION_CATEGORIES } from '../../shared/constants/database.js';
import { createdAt, sqlValueList, uuidPk } from './_helpers.js';
import { projects } from './projects.js';
import { users } from './users.js';

// One row per person per thing that happened: the person's inbox. Written in the same transaction as the change it reports.
// It is a message, not a record of truth: the audit log stays the history. Rows are only ever marked read.
export const notifications = pgTable(
  'notifications',
  {
    id: uuidPk(),
    userId: uuid('user_id').notNull(),
    projectId: uuid('project_id').notNull(),
    category: text('category').notNull(),
    /** What happened, for example "instruction.issued". */
    event: text('event').notNull(),
    entityType: text('entity_type').notNull(),
    entityId: uuid('entity_id').notNull(),
    title: text('title').notNull(),
    body: text('body'),
    actorUserId: uuid('actor_user_id'),
    createdAt: createdAt(),
    readAt: timestamp('read_at', { withTimezone: true, mode: 'date' }),
  },
  (table) => [
    foreignKey({ name: 'notifications_user_fk', columns: [table.userId], foreignColumns: [users.id] }).onDelete('restrict'),
    foreignKey({ name: 'notifications_project_fk', columns: [table.projectId], foreignColumns: [projects.id] }).onDelete('restrict'),
    foreignKey({ name: 'notifications_actor_fk', columns: [table.actorUserId], foreignColumns: [users.id] }).onDelete('restrict'),
    check('notifications_category_check', sql`${table.category} IN (${sqlValueList(NOTIFICATION_CATEGORIES)})`),
    index('notifications_user_created_idx').on(table.userId, table.createdAt.desc()),
    index('notifications_user_unread_idx').on(table.userId).where(sql`${table.readAt} IS NULL`),
  ],
);
