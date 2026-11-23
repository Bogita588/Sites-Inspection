import { sql } from 'drizzle-orm';
import { check, foreignKey, index, integer, pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { ACCESS_LINK_PURPOSES, ACCESS_LINK_RECORD_TYPES } from '../../shared/constants/database.js';
import { createdAt, sqlValueList, uuidPk } from './_helpers.js';
import { instructions } from './site-operations.js';
import { projects } from './projects.js';
import { users } from './users.js';

const tz = { withTimezone: true, mode: 'date' } as const;

// A link in an email that opens one record for one person without a password. Only a hash of the token is kept, so a copy of the
// database cannot be used to open anything. Whether a link still works is worked out when it is opened (from the record's state and
// the dates here), never stored.
export const accessLinks = pgTable(
  'access_links',
  {
    id: uuidPk(),
    /** SHA-256 of the token in the email. The token itself is never stored. */
    tokenHash: text('token_hash').notNull(),
    projectId: uuid('project_id').notNull(),
    /** The person the link was made for: it opens what this person may see, nothing more. */
    recipientUserId: uuid('recipient_user_id').notNull(),
    recordType: text('record_type').notNull(),
    recordId: uuid('record_id').notNull(),
    purpose: text('purpose').notNull().default('view'),
    /** The email this link was made for, so a send that is retried replaces its link instead of piling up. */
    deliveryId: uuid('delivery_id'),
    /** Null when the system made it (the email worker). */
    createdBy: uuid('created_by'),
    createdAt: createdAt(),
    revokedAt: timestamp('revoked_at', tz),
    revokedBy: uuid('revoked_by'),
    lastOpenedAt: timestamp('last_opened_at', tz),
    openCount: integer('open_count').notNull().default(0),
    /** When the person last asked for a new link; limits how often the project manager is told. */
    renewalRequestedAt: timestamp('renewal_requested_at', tz),
  },
  (table) => [
    foreignKey({ name: 'access_links_project_fk', columns: [table.projectId], foreignColumns: [projects.id] }).onDelete('restrict'),
    foreignKey({ name: 'access_links_recipient_fk', columns: [table.recipientUserId], foreignColumns: [users.id] }).onDelete('restrict'),
    foreignKey({ name: 'access_links_created_by_fk', columns: [table.createdBy], foreignColumns: [users.id] }).onDelete('restrict'),
    foreignKey({ name: 'access_links_revoked_by_fk', columns: [table.revokedBy], foreignColumns: [users.id] }).onDelete('restrict'),
    check('access_links_record_type_check', sql`${table.recordType} IN (${sqlValueList(ACCESS_LINK_RECORD_TYPES)})`),
    check('access_links_purpose_check', sql`${table.purpose} IN (${sqlValueList(ACCESS_LINK_PURPOSES)})`),
    check('access_links_open_count_check', sql`${table.openCount} >= 0`),
    uniqueIndex('access_links_token_hash_unique').on(table.tokenHash),
    index('access_links_record_idx').on(table.recordType, table.recordId),
    index('access_links_delivery_idx').on(table.deliveryId).where(sql`${table.deliveryId} IS NOT NULL`),
  ],
);

// A six-digit code emailed to the person a link was made for, before the link may be used to act (acknowledge, reply, send work).
// Only a hash is kept. A code is used once, lasts minutes, and locks after a few wrong tries.
export const accessLinkCodes = pgTable(
  'access_link_codes',
  {
    id: uuidPk(),
    linkId: uuid('link_id').notNull(),
    codeHash: text('code_hash').notNull(),
    expiresAt: timestamp('expires_at', tz).notNull(),
    attempts: integer('attempts').notNull().default(0),
    usedAt: timestamp('used_at', tz),
    createdAt: createdAt(),
  },
  (table) => [
    foreignKey({ name: 'access_link_codes_link_fk', columns: [table.linkId], foreignColumns: [accessLinks.id] }).onDelete('restrict'),
    check('access_link_codes_attempts_check', sql`${table.attempts} >= 0`),
    index('access_link_codes_link_idx').on(table.linkId, table.createdAt.desc()),
  ],
);

// The email about an issued instruction to one contact, prepared by a person for sending from their own mail app (or sent from the platform).
// The platform cannot see whether a prepared email was sent, so the person confirms it; one that is not confirmed is chased after a day.
export const instructionEmails = pgTable(
  'instruction_emails',
  {
    id: uuidPk(),
    projectId: uuid('project_id').notNull(),
    instructionId: uuid('instruction_id').notNull(),
    recipientUserId: uuid('recipient_user_id').notNull(),
    /** The link in the email, made when the email was prepared. */
    linkId: uuid('link_id').notNull(),
    /** 'mail_app' once the person opened the draft; 'platform' when the platform sent it. Null until either happens. */
    method: text('method'),
    preparedBy: uuid('prepared_by').notNull(),
    preparedAt: createdAt(),
    openedAt: timestamp('opened_at', tz),
    confirmedAt: timestamp('confirmed_at', tz),
    confirmedBy: uuid('confirmed_by'),
    /** Set when the unconfirmed email was chased, so it is chased once. */
    reminderSentAt: timestamp('reminder_sent_at', tz),
    /** Set when a newer email for the same contact replaced this one. */
    supersededAt: timestamp('superseded_at', tz),
  },
  (table) => [
    foreignKey({ name: 'instruction_emails_project_fk', columns: [table.projectId], foreignColumns: [projects.id] }).onDelete('restrict'),
    foreignKey({ name: 'instruction_emails_instruction_fk', columns: [table.instructionId], foreignColumns: [instructions.id] }).onDelete('restrict'),
    foreignKey({ name: 'instruction_emails_recipient_fk', columns: [table.recipientUserId], foreignColumns: [users.id] }).onDelete('restrict'),
    foreignKey({ name: 'instruction_emails_link_fk', columns: [table.linkId], foreignColumns: [accessLinks.id] }).onDelete('restrict'),
    foreignKey({ name: 'instruction_emails_prepared_by_fk', columns: [table.preparedBy], foreignColumns: [users.id] }).onDelete('restrict'),
    foreignKey({ name: 'instruction_emails_confirmed_by_fk', columns: [table.confirmedBy], foreignColumns: [users.id] }).onDelete('restrict'),
    check('instruction_emails_method_check', sql`${table.method} IS NULL OR ${table.method} IN ('mail_app', 'platform')`),
    index('instruction_emails_instruction_idx').on(table.instructionId, table.recipientUserId),
    index('instruction_emails_unconfirmed_idx').on(table.preparedAt).where(sql`${table.confirmedAt} IS NULL AND ${table.supersededAt} IS NULL AND ${table.reminderSentAt} IS NULL`),
  ],
);
