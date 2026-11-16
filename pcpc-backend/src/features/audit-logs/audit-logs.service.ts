import type { Tx } from '../../database/transaction.js';
import { auditLogsRepository } from './audit-logs.repository.js';
import type {
  AuditEntry,
  AuditEntryInput,
  AuditLogFilter,
  AuditLogPage,
  AuditSearchFilter,
  PageRequest,
} from './audit-logs.types.js';

export const AUDIT_LOG_DEFAULT_PAGE_SIZE = 50;
export const AUDIT_LOG_MAX_PAGE_SIZE = 200;

/**
 * Records an audit entry inside the caller's transaction. `tx` is required,
 * so an entry cannot be written outside the transaction of the change it
 * records (Engineering Rule 3).
 */
export function recordAudit(tx: Tx, entry: AuditEntryInput): Promise<AuditEntry> {
  return auditLogsRepository.insert(entry, tx);
}

/** Paginated read for a later audit-history endpoint. No routes yet. */
export async function listAuditEntries(
  filter: AuditLogFilter,
  page: PageRequest = {},
): Promise<AuditLogPage> {
  const limit = Math.min(
    Math.max(Math.trunc(page.limit ?? AUDIT_LOG_DEFAULT_PAGE_SIZE), 1),
    AUDIT_LOG_MAX_PAGE_SIZE,
  );
  const offset = Math.max(Math.trunc(page.offset ?? 0), 0);
  const items = await auditLogsRepository.list(filter, limit, offset);
  return { items, limit, offset };
}

export async function searchAuditEntries(filter: AuditSearchFilter, page: PageRequest = {}) {
  const limit = Math.min(Math.max(Math.trunc(page.limit ?? AUDIT_LOG_DEFAULT_PAGE_SIZE), 1), AUDIT_LOG_MAX_PAGE_SIZE);
  const offset = Math.max(Math.trunc(page.offset ?? 0), 0);
  const { rows, total } = await auditLogsRepository.search(filter, limit, offset);
  return { items: rows, total, limit, offset };
}

export const auditFacets = () => auditLogsRepository.facets();
