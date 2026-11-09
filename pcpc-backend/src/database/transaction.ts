import { db, type Database } from './index.js';

/**
 * A Drizzle transaction. Functions that must run inside the transaction of
 * the change they belong to (recordAudit, nextReference) take `tx: Tx`.
 * Passing the root `db` instance is a compile error.
 */
export type Tx = Parameters<Parameters<Database['transaction']>[0]>[0];

/** Either the root database instance or a transaction. Repositories accept this. */
export type DbExecutor = Database | Tx;

/**
 * Runs `fn` in one database transaction. Commits when `fn` resolves. Rolls
 * back on any thrown error and rethrows that same error. Services own
 * transaction boundaries; repositories only accept the `tx` they are given.
 */
export function withTransaction<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
  return db.transaction(fn);
}
