import { sql } from 'drizzle-orm';
import { boolean, check, foreignKey, index, integer, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { DELIVERY_STATUSES, NOTIFICATION_CATEGORIES } from '../../shared/constants/database.js';
import { createdAt, sqlValueList, updatedAt, uuidPk } from './_helpers.js';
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

// The outbox for email: one row per notification that should also be emailed, written in the same transaction as the notification.
// The email's words are not stored here; they are built from the notification when it is sent. A worker picks up the rows that are due.
export const notificationDeliveries = pgTable(
  'notification_deliveries',
  {
    id: uuidPk(),
    notificationId: uuid('notification_id').notNull(),
    userId: uuid('user_id').notNull(),
    status: text('status').notNull().default('pending'),
    /** Sends tried so far, successful or not. */
    attempts: integer('attempts').notNull().default(0),
    /** When it is next due. While a worker holds the row this is pushed on, so a crash is retried and nothing is sent twice at once. */
    nextAttemptAt: timestamp('next_attempt_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
    lastError: text('last_error'),
    sentAt: timestamp('sent_at', { withTimezone: true, mode: 'date' }),
    /** The id the mail service gave the message. */
    providerMessageId: text('provider_message_id'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    foreignKey({ name: 'notification_deliveries_notification_fk', columns: [table.notificationId], foreignColumns: [notifications.id] }).onDelete('restrict'),
    foreignKey({ name: 'notification_deliveries_user_fk', columns: [table.userId], foreignColumns: [users.id] }).onDelete('restrict'),
    check('notification_deliveries_status_check', sql`${table.status} IN (${sqlValueList(DELIVERY_STATUSES)})`),
    check('notification_deliveries_attempts_check', sql`${table.attempts} >= 0`),
    uniqueIndex('notification_deliveries_notification_unique').on(table.notificationId),
    index('notification_deliveries_due_idx').on(table.nextAttemptAt).where(sql`${table.status} = 'pending'`),
  ],
);

// What a person has switched off. No row means the default: on.
export const notificationPreferences = pgTable(
  'notification_preferences',
  {
    userId: uuid('user_id').notNull(),
    category: text('category').notNull(),
    emailEnabled: boolean('email_enabled').notNull(),
    updatedAt: updatedAt(),
  },
  (table) => [
    primaryKey({ name: 'notification_preferences_pk', columns: [table.userId, table.category] }),
    foreignKey({ name: 'notification_preferences_user_fk', columns: [table.userId], foreignColumns: [users.id] }).onDelete('restrict'),
    check('notification_preferences_category_check', sql`${table.category} IN (${sqlValueList(NOTIFICATION_CATEGORIES)})`),
  ],
);
