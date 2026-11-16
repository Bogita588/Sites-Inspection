import { sql } from 'drizzle-orm';
import { check, customType, foreignKey, index, pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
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

const bytea = customType<{ data: Buffer; driverData: Buffer }>({ dataType: () => 'bytea' });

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

/** An organisation's logo for printed forms. Kept apart from the organisation so the image bytes never travel with its ordinary records. */
export const organisationLogos = pgTable(
  'organisation_logos',
  {
    organisationId: uuid('organisation_id').primaryKey(),
    contentType: text('content_type').notNull(),
    data: bytea('data').notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  },
  (table) => [
    foreignKey({ name: 'organisation_logos_organisation_fk', columns: [table.organisationId], foreignColumns: [organisations.id] }).onDelete('restrict'),
    check('organisation_logos_type_check', sql`${table.contentType} IN ('image/png', 'image/jpeg')`),
  ],
);
