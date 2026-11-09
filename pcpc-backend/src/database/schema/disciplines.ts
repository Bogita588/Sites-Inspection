import { uniqueIndex, pgTable, text } from 'drizzle-orm/pg-core';
import { activeColumn, createdAt, updatedAt, uuidPk } from './_helpers.js';

// Lookup table: timestamps only. No deleted_at or version. Entries are
// retired with is_active = false, never deleted.
export const disciplines = pgTable(
  'disciplines',
  {
    id: uuidPk(),
    key: text('key').notNull(),
    name: text('name').notNull(),
    isActive: activeColumn(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [uniqueIndex('disciplines_key_unique').on(table.key)],
);
