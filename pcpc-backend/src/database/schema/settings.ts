import { jsonb, pgTable, text, uuid, foreignKey, timestamp } from 'drizzle-orm/pg-core';
import { users } from './users.js';

// Small system-wide switches (for example whether email is sent). One row per key; the value is JSON.
// Changes are audited by the service, so this table needs no history of its own.
export const systemSettings = pgTable(
  'system_settings',
  {
    key: text('key').primaryKey(),
    value: jsonb('value').notNull(),
    updatedBy: uuid('updated_by'),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  },
  (table) => [foreignKey({ name: 'system_settings_updated_by_fk', columns: [table.updatedBy], foreignColumns: [users.id] }).onDelete('restrict')],
);
