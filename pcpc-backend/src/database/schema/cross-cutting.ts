import { sql } from 'drizzle-orm';
import {
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { users } from './users.js';
import { projects } from './projects.js';
import { createdAt, uuidPk } from './_helpers.js';

export const auditLogs = pgTable(
  'audit_logs',
  {
    id: uuidPk(),
    occurredAt: timestamp('occurred_at', {
      withTimezone: true,
      mode: 'date',
    }).notNull().defaultNow(),
    actorUserId: uuid('actor_user_id'),
    action: text('action').notNull(),
    entityType: text('entity_type').notNull(),
    entityId: uuid('entity_id').notNull(),
    projectId: uuid('project_id'),
    previousValue: jsonb('previous_value'),
    newValue: jsonb('new_value'),
    reason: text('reason'),
    requestId: text('request_id'),
    metadata: jsonb('metadata'),
  },
  (table) => [
    foreignKey({
      name: 'audit_logs_actor_user_fk',
      columns: [table.actorUserId],
      foreignColumns: [users.id],
    }).onDelete('restrict'),
    foreignKey({
      name: 'audit_logs_project_fk',
      columns: [table.projectId],
      foreignColumns: [projects.id],
    }).onDelete('restrict'),
    index('audit_logs_project_occurred_idx').on(
      table.projectId,
      table.occurredAt,
    ),
    index('audit_logs_entity_idx').on(table.entityType, table.entityId),
    index('audit_logs_actor_occurred_idx').on(
      table.actorUserId,
      table.occurredAt,
    ),
  ],
);

export const idempotencyKeys = pgTable(
  'idempotency_keys',
  {
    id: uuidPk(),
    key: text('key').notNull(),
    userId: uuid('user_id').notNull(),
    requestHash: text('request_hash').notNull(),
    responseStatus: integer('response_status'),
    responseBody: jsonb('response_body'),
    createdAt: createdAt(),
    expiresAt: timestamp('expires_at', {
      withTimezone: true,
      mode: 'date',
    }).notNull(),
  },
  (table) => [
    foreignKey({
      name: 'idempotency_keys_user_fk',
      columns: [table.userId],
      foreignColumns: [users.id],
    }).onDelete('cascade'),
    uniqueIndex('idempotency_keys_user_key_unique').on(
      table.userId,
      table.key,
    ),
    index('idempotency_keys_expires_at_idx').on(table.expiresAt),
    check(
      'idempotency_keys_request_hash_not_empty',
      sql`length(${table.requestHash}) > 0`,
    ),
  ],
);

export const referenceCounters = pgTable(
  'reference_counters',
  {
    projectId: uuid('project_id').notNull(),
    recordType: text('record_type').notNull(),
    lastNumber: integer('last_number').notNull().default(0),
  },
  (table) => [
    primaryKey({
      name: 'reference_counters_pk',
      columns: [table.projectId, table.recordType],
    }),
    foreignKey({
      name: 'reference_counters_project_fk',
      columns: [table.projectId],
      foreignColumns: [projects.id],
    }).onDelete('restrict'),
    check(
      'reference_counters_last_number_check',
      sql`${table.lastNumber} >= 0`,
    ),
    check(
      'reference_counters_record_type_check',
      sql`${table.recordType} IN ('site_visit', 'instruction', 'defect', 'observation')`,
    ),
  ],
);