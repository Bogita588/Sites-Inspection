import { sql } from 'drizzle-orm';
import { boolean, check, foreignKey, index, integer, pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { DOCUMENT_CATEGORIES, REVISION_STATUSES, VISIBILITIES } from '../../shared/constants/database.js';
import { disciplines } from './disciplines.js';
import { projects } from './projects.js';
import { users } from './users.js';
import { createdAt, deletedAt, sqlValueList, updatedAt, uuidPk, versionColumn } from './_helpers.js';

const tz = { withTimezone: true, mode: 'date' } as const;

// A document is the stable identity (DOC-0001). Its content lives in revisions, which are
// never overwritten. The file for a revision is an attachment with entity_type 'document_revision'.
export const documents = pgTable(
  'documents',
  {
    id: uuidPk(),
    projectId: uuid('project_id').notNull(),
    reference: text('reference').notNull(),
    category: text('category').notNull(),
    title: text('title').notNull(),
    disciplineId: uuid('discipline_id'),
    visibility: text('visibility').notNull().default('contractor'),
    // Counter for revision numbers. Updated with a single UPDATE ... RETURNING, so it is race-safe.
    lastRevisionNumber: integer('last_revision_number').notNull().default(0),
    createdBy: uuid('created_by').notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    deletedAt: deletedAt(),
    version: versionColumn(),
  },
  (table) => [
    foreignKey({ name: 'documents_project_fk', columns: [table.projectId], foreignColumns: [projects.id] }).onDelete('restrict'),
    foreignKey({ name: 'documents_discipline_fk', columns: [table.disciplineId], foreignColumns: [disciplines.id] }).onDelete('restrict'),
    foreignKey({ name: 'documents_created_by_fk', columns: [table.createdBy], foreignColumns: [users.id] }).onDelete('restrict'),
    check('documents_category_check', sql`${table.category} IN (${sqlValueList(DOCUMENT_CATEGORIES)})`),
    check('documents_visibility_check', sql`${table.visibility} IN (${sqlValueList(VISIBILITIES)})`),
    uniqueIndex('documents_project_reference_unique').on(table.projectId, table.reference),
    index('documents_project_category_idx').on(table.projectId, table.category),
  ],
);

// Revisions are never deleted or edited. At most one revision per document is the current
// approved one (enforced by the partial unique index below).
export const documentRevisions = pgTable(
  'document_revisions',
  {
    id: uuidPk(),
    documentId: uuid('document_id').notNull(),
    projectId: uuid('project_id').notNull(),
    revisionNumber: integer('revision_number').notNull(),
    revisionLabel: text('revision_label'),
    status: text('status').notNull().default('for_review'),
    isCurrent: boolean('is_current').notNull().default(false),
    decidedBy: uuid('decided_by'),
    decidedAt: timestamp('decided_at', tz),
    decisionComment: text('decision_comment'),
    createdBy: uuid('created_by').notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    version: versionColumn(),
  },
  (table) => [
    foreignKey({ name: 'document_revisions_document_fk', columns: [table.documentId], foreignColumns: [documents.id] }).onDelete('restrict'),
    foreignKey({ name: 'document_revisions_project_fk', columns: [table.projectId], foreignColumns: [projects.id] }).onDelete('restrict'),
    foreignKey({ name: 'document_revisions_decided_by_fk', columns: [table.decidedBy], foreignColumns: [users.id] }).onDelete('restrict'),
    foreignKey({ name: 'document_revisions_created_by_fk', columns: [table.createdBy], foreignColumns: [users.id] }).onDelete('restrict'),
    check('document_revisions_status_check', sql`${table.status} IN (${sqlValueList(REVISION_STATUSES)})`),
    check('document_revisions_current_is_approved_check', sql`NOT ${table.isCurrent} OR ${table.status} = 'approved'`),
    uniqueIndex('document_revisions_number_unique').on(table.documentId, table.revisionNumber),
    uniqueIndex('document_revisions_one_current_unique').on(table.documentId).where(sql`${table.isCurrent}`),
    index('document_revisions_document_idx').on(table.documentId),
  ],
);
