import { and, desc, eq, gte, lt, type SQL } from 'drizzle-orm';
import { db } from '../../database/index.js';
import { auditLogs } from '../../database/schema/index.js';
import type { DbExecutor } from '../../database/transaction.js';
import type { AuditEntry, AuditEntryInput, AuditLogFilter } from './audit-logs.types.js';

export const auditLogsRepository = {
  async insert(entry: AuditEntryInput, tx: DbExecutor = db): Promise<AuditEntry> {
    const [row] = await tx
      .insert(auditLogs)
      .values({
        actorUserId: entry.actorUserId,
        action: entry.action,
        entityType: entry.entityType,
        entityId: entry.entityId,
        projectId: entry.projectId ?? null,
        previousValue: entry.previousValue ?? null,
        newValue: entry.newValue ?? null,
        reason: entry.reason ?? null,
        requestId: entry.requestId ?? null,
        metadata: entry.metadata ?? null,
      })
      .returning();
    if (!row) throw new Error('audit_logs insert returned no row');
    return row;
  },

  /** Newest first. Ties are broken by id (UUIDv7, so also time-ordered). */
  async list(
    filter: AuditLogFilter,
    limit: number,
    offset: number,
    tx: DbExecutor = db,
  ): Promise<AuditEntry[]> {
    const conditions: SQL[] = [];
    if (filter.projectId) conditions.push(eq(auditLogs.projectId, filter.projectId));
    if (filter.entity) {
      conditions.push(eq(auditLogs.entityType, filter.entity.type));
      conditions.push(eq(auditLogs.entityId, filter.entity.id));
    }
    if (filter.actorUserId) conditions.push(eq(auditLogs.actorUserId, filter.actorUserId));
    if (filter.from) conditions.push(gte(auditLogs.occurredAt, filter.from));
    if (filter.to) conditions.push(lt(auditLogs.occurredAt, filter.to));

    return tx
      .select()
      .from(auditLogs)
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(desc(auditLogs.occurredAt), desc(auditLogs.id))
      .limit(limit)
      .offset(offset);
  },
};
