import { boolean, pgTable, text } from 'drizzle-orm/pg-core';
import { activeColumn, createdAt, updatedAt, uuidPk } from './_helpers.js';

// The disciplines a person or a record can be tagged with. An administrator manages the list. A discipline is never deleted (old records
// point at it); it is made inactive, and then no longer offered.
export const disciplines = pgTable('disciplines', {
  id: uuidPk(),
  key: text('key').notNull().unique(),
  name: text('name').notNull(),
  /** A short code for labels and filters, for example ARCH. */
  shortCode: text('short_code'),
  /** Whether someone of this discipline may be a project's project manager. */
  mayBePm: boolean('may_be_pm').notNull().default(true),
  isActive: activeColumn(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});
