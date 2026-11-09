import { sql } from 'drizzle-orm';
import { check, index, pgTable, text, uniqueIndex } from 'drizzle-orm/pg-core';
import { ORGANISATION_TYPES } from '../../shared/constants/database.js';
import {
  createdAt,
  deletedAt,
  updatedAt,
  sqlValueList,
  uuidPk,
  versionColumn,
  activeColumn,
} from './_helpers.js';

export const organisations = pgTable(
  'organisations',
  {
    id: uuidPk(),
    name: text('name').notNull(),
    type: text('type').notNull(),
    registrationNumber: text('registration_number'),
    contactEmail: text('contact_email'),
    contactPhone: text('contact_phone'),
    isActive: activeColumn(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    deletedAt: deletedAt(),
    version: versionColumn(),
  },
  (table) => [
    check('organisations_type_check', sql`${table.type} IN (${sqlValueList(ORGANISATION_TYPES)})`),
    uniqueIndex('organisations_name_active_unique')
      .on(sql`lower(${table.name})`)
      .where(sql`${table.deletedAt} IS NULL`),
    index('organisations_type_idx').on(table.type),
  ],
);
