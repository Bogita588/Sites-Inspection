import { sql, type SQL } from 'drizzle-orm';
import { boolean, integer, timestamp, uuid } from 'drizzle-orm/pg-core';
import { newId } from '../../shared/utils/uuid.js';

export function uuidPk() {
  return uuid('id')
    .primaryKey()
    .$defaultFn(() => newId());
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

/**
 * Renders a compile-time constant list (from shared/constants/database.ts) as
 * inline SQL string literals for CHECK constraints: `'a', 'b', 'c'`.
 * DDL cannot use bind parameters. With `sql\`${value}\``, drizzle-kit emits
 * `$1, $2` placeholders, which produces an invalid migration. Only pass
 * trusted constants, never user input.
 */
export function sqlValueList(values: readonly string[]): SQL {
  return sql.raw(values.map((value) => `'${value.replaceAll("'", "''")}'`).join(', '));
}

export function utcNowSql() {
  return sql`now()`;
}
