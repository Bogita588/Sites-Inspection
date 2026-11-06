import { uniqueIndex, pgTable, text, boolean } from 'drizzle-orm/pg-core';
import { uuidPk } from './_helpers.js';

export const disciplines = pgTable(
  'disciplines',
  {
    id: uuidPk(),
    key: text('key').notNull(),
    name: text('name').notNull(),
    isActive: boolean('is_active').notNull().default(true),
  },
  (table) => [
    uniqueIndex('disciplines_key_unique').on(table.key),
  ],
);