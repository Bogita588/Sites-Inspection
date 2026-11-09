import { sql } from 'drizzle-orm';
import { check, foreignKey, index, pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { USER_TOKEN_PURPOSES } from '../../shared/constants/database.js';
import { users } from './users.js';
import { createdAt, sqlValueList, uuidPk } from './_helpers.js';

// One row per issued refresh token. Tokens rotate on every use; a token that
// is presented a second time means theft, so its whole family is revoked.
// Only the SHA-256 hash of the token is stored, never the token itself.
export const refreshTokens = pgTable(
  'refresh_tokens',
  {
    id: uuidPk(),
    userId: uuid('user_id').notNull(),
    familyId: uuid('family_id').notNull(),
    tokenHash: text('token_hash').notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true, mode: 'date' }).notNull(),
    usedAt: timestamp('used_at', { withTimezone: true, mode: 'date' }),
    revokedAt: timestamp('revoked_at', { withTimezone: true, mode: 'date' }),
    userAgent: text('user_agent'),
    createdAt: createdAt(),
  },
  (table) => [
    foreignKey({
      name: 'refresh_tokens_user_fk',
      columns: [table.userId],
      foreignColumns: [users.id],
    }).onDelete('restrict'),
    uniqueIndex('refresh_tokens_token_hash_unique').on(table.tokenHash),
    index('refresh_tokens_user_idx').on(table.userId),
    index('refresh_tokens_family_idx').on(table.familyId),
  ],
);

// One-time tokens for invitations and password resets. Only the SHA-256 hash is stored.
// Until an email service exists, an administrator hands the token to the person.
export const userTokens = pgTable(
  'user_tokens',
  {
    id: uuidPk(),
    userId: uuid('user_id').notNull(),
    purpose: text('purpose').notNull(),
    tokenHash: text('token_hash').notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true, mode: 'date' }).notNull(),
    usedAt: timestamp('used_at', { withTimezone: true, mode: 'date' }),
    createdBy: uuid('created_by'),
    createdAt: createdAt(),
  },
  (table) => [
    foreignKey({ name: 'user_tokens_user_fk', columns: [table.userId], foreignColumns: [users.id] }).onDelete('restrict'),
    foreignKey({ name: 'user_tokens_created_by_fk', columns: [table.createdBy], foreignColumns: [users.id] }).onDelete('restrict'),
    check('user_tokens_purpose_check', sql`${table.purpose} IN (${sqlValueList(USER_TOKEN_PURPOSES)})`),
    uniqueIndex('user_tokens_token_hash_unique').on(table.tokenHash),
    index('user_tokens_user_idx').on(table.userId),
  ],
);
