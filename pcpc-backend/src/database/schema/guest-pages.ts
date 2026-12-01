import { sql } from 'drizzle-orm';
import { check, foreignKey, index, integer, pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { GUEST_AUDIENCES } from '../../shared/constants/database.js';
import { createdAt, sqlValueList, uuidPk } from './_helpers.js';
import { projects } from './projects.js';
import { siteVisits } from './site-operations.js';
import { users } from './users.js';

const tz = { withTimezone: true, mode: 'date' } as const;

// A guest page: one link for one named outside contact (contractor, client or beneficiary) covering everything on ONE inspection that is
// addressed to their side. It replaces signing in for people who are not PLENG staff. Only a hash of the token is kept. Whether it still
// works is worked out when it is opened, from expires_at and revoked_at; it is never stored.
export const guestPages = pgTable(
  'guest_pages',
  {
    id: uuidPk(),
    tokenHash: text('token_hash').notNull(),
    projectId: uuid('project_id').notNull(),
    siteVisitId: uuid('site_visit_id').notNull(),
    /** The named contact the page was made for (a user with no password, registered on the project). */
    recipientUserId: uuid('recipient_user_id').notNull(),
    /** What the page shows and allows: decided by the recipient's side, never by the link. */
    audience: text('audience').notNull(),
    expiresAt: timestamp('expires_at', tz).notNull(),
    createdBy: uuid('created_by').notNull(),
    createdAt: createdAt(),
    revokedAt: timestamp('revoked_at', tz),
    revokedBy: uuid('revoked_by'),
    lastOpenedAt: timestamp('last_opened_at', tz),
    openCount: integer('open_count').notNull().default(0),
    /** When the person last asked for a new page; limits how often the project manager is told. */
    renewalRequestedAt: timestamp('renewal_requested_at', tz),
  },
  (table) => [
    foreignKey({ name: 'guest_pages_project_fk', columns: [table.projectId], foreignColumns: [projects.id] }).onDelete('restrict'),
    foreignKey({ name: 'guest_pages_site_visit_fk', columns: [table.siteVisitId], foreignColumns: [siteVisits.id] }).onDelete('restrict'),
    foreignKey({ name: 'guest_pages_recipient_fk', columns: [table.recipientUserId], foreignColumns: [users.id] }).onDelete('restrict'),
    foreignKey({ name: 'guest_pages_created_by_fk', columns: [table.createdBy], foreignColumns: [users.id] }).onDelete('restrict'),
    foreignKey({ name: 'guest_pages_revoked_by_fk', columns: [table.revokedBy], foreignColumns: [users.id] }).onDelete('restrict'),
    check('guest_pages_audience_check', sql`${table.audience} IN (${sqlValueList(GUEST_AUDIENCES)})`),
    check('guest_pages_open_count_check', sql`${table.openCount} >= 0`),
    uniqueIndex('guest_pages_token_hash_unique').on(table.tokenHash),
    index('guest_pages_visit_idx').on(table.siteVisitId, table.recipientUserId),
  ],
);

// The six-digit code emailed to the contact before the page may be used to act. Same rules as the instruction links: only a hash is kept,
// a code is used once, lasts minutes, and locks after a few wrong tries.
export const guestPageCodes = pgTable(
  'guest_page_codes',
  {
    id: uuidPk(),
    pageId: uuid('page_id').notNull(),
    codeHash: text('code_hash').notNull(),
    expiresAt: timestamp('expires_at', tz).notNull(),
    attempts: integer('attempts').notNull().default(0),
    usedAt: timestamp('used_at', tz),
    createdAt: createdAt(),
  },
  (table) => [
    foreignKey({ name: 'guest_page_codes_page_fk', columns: [table.pageId], foreignColumns: [guestPages.id] }).onDelete('restrict'),
    check('guest_page_codes_attempts_check', sql`${table.attempts} >= 0`),
    index('guest_page_codes_page_idx').on(table.pageId, table.createdAt.desc()),
  ],
);
