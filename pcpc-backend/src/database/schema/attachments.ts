import { sql } from 'drizzle-orm';
import { bigint, check, date, foreignKey, index, integer, pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { ATTACHMENT_ENTITY_TYPES, ATTACHMENT_KINDS, ATTACHMENT_STATUSES } from '../../shared/constants/database.js';
import { projects } from './projects.js';
import { users } from './users.js';
import { createdAt, deletedAt, sqlValueList, updatedAt, uuidPk, versionColumn } from './_helpers.js';

// Evidence files. Bytes live in object storage; this table holds the record.
// entity_id points at a row in the table named by entity_type. That is a polymorphic
// link, so the service verifies it exists in the same project before inserting.
export const attachments = pgTable(
  'attachments',
  {
    id: uuidPk(),
    projectId: uuid('project_id').notNull(),
    entityType: text('entity_type').notNull(),
    entityId: uuid('entity_id').notNull(),
    storageKey: text('storage_key').notNull(),
    originalFilename: text('original_filename').notNull(),
    mimeType: text('mime_type').notNull(),
    sizeBytes: bigint('size_bytes', { mode: 'number' }).notNull(),
    checksumSha256: text('checksum_sha256'),
    // Chosen by the device so a retried registration (or an offline one) never creates a duplicate.
    clientId: text('client_id'),
    status: text('status').notNull().default('pending'),
    // 'sim_page' marks a photo of a page of the physical Site Instruction Manual.
    kind: text('kind').notNull().default('evidence'),
    simPageNumber: integer('sim_page_number'),
    // Who signed a page of the paper manual: all optional, and only for a SIM page. The name, the organisation and the role as written
    // on the page, and the date of the signature or acknowledgement.
    signatoryName: text('signatory_name'),
    signatoryOrganisation: text('signatory_organisation'),
    signatoryRole: text('signatory_role'),
    signedOn: date('signed_on'),
    // Photos only, filled once the smaller sizes exist (null until then, and for anything that is not a photo the processor can read).
    // placeholder is a ThumbHash (about 25 bytes, base64): a blurred preview the page shows while the real photo loads.
    width: integer('width'),
    height: integer('height'),
    placeholder: text('placeholder'),
    processedAt: timestamp('processed_at', { withTimezone: true, mode: 'date' }),
    // A short line the person who took the photo may write for it (what it shows). Optional; the viewer builds a plain line when it is empty.
    caption: text('caption'),
    uploadedBy: uuid('uploaded_by').notNull(),
    confirmedAt: timestamp('confirmed_at', { withTimezone: true, mode: 'date' }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    deletedAt: deletedAt(),
    // Set when a removed file stayed removed past its 30 days and the stored copy was erased. The row stays, for the record.
    purgedAt: timestamp('purged_at', { withTimezone: true, mode: 'date' }),
    version: versionColumn(),
  },
  (table) => [
    foreignKey({ name: 'attachments_project_fk', columns: [table.projectId], foreignColumns: [projects.id] }).onDelete('restrict'),
    foreignKey({ name: 'attachments_uploaded_by_fk', columns: [table.uploadedBy], foreignColumns: [users.id] }).onDelete('restrict'),
    check('attachments_entity_type_check', sql`${table.entityType} IN (${sqlValueList(ATTACHMENT_ENTITY_TYPES)})`),
    check('attachments_status_check', sql`${table.status} IN (${sqlValueList(ATTACHMENT_STATUSES)})`),
    check('attachments_size_check', sql`${table.sizeBytes} > 0`),
    check('attachments_dimensions_check', sql`(${table.width} IS NULL OR ${table.width} > 0) AND (${table.height} IS NULL OR ${table.height} > 0)`),
    check('attachments_caption_check', sql`${table.caption} IS NULL OR char_length(${table.caption}) BETWEEN 1 AND 120`),
    check('attachments_kind_check', sql`${table.kind} IN (${sqlValueList(ATTACHMENT_KINDS)})`),
    check('attachments_sim_page_number_check', sql`${table.simPageNumber} IS NULL OR (${table.kind} = 'sim_page' AND ${table.simPageNumber} > 0)`),
    uniqueIndex('attachments_storage_key_unique').on(table.storageKey),
    uniqueIndex('attachments_uploader_client_id_unique')
      .on(table.uploadedBy, table.clientId)
      .where(sql`${table.clientId} IS NOT NULL`),
    index('attachments_entity_idx').on(table.entityType, table.entityId),
    index('attachments_project_idx').on(table.projectId),
  ],
);
