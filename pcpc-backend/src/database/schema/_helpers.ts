import { sql } from 'drizzle-orm';
import {
  boolean,
  integer,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import { newId } from '../../shared/utils/uuid.js';

export function uuidPk() {
  return uuid('id').primaryKey().$defaultFn(() => newId());
}

export function createdAt() {
  return timestamp('created_at', {
    withTimezone: true,
    mode: 'date',
  })
    .notNull()
    .defaultNow();
}

export function updatedAt() {
  return timestamp('updated_at', {
    withTimezone: true,
    mode: 'date',
  })
    .notNull()
    .defaultNow();
}

export function deletedAt() {
  return timestamp('deleted_at', {
    withTimezone: true,
    mode: 'date',
  });
}

export function versionColumn() {
  return integer('version').notNull().default(1);
}

export function activeColumn() {
  return boolean('is_active').notNull().default(true);
}

export function utcNowSql() {
  return sql`now()`;
}