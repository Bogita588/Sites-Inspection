import { and, desc, eq, gte, ilike, lt, or, sql, type SQL } from 'drizzle-orm';
import { db } from '../../database/index.js';
import { auditLogs, projects, users } from '../../database/schema/index.js';
import type { DbExecutor } from '../../database/transaction.js';
import type { AuditEntry, AuditEntryInput, AuditLogFilter, AuditSearchFilter } from './audit-logs.types.js';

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

  /** For the administrator's audit explorer: entries with who did it and which project, and the number that match. */
  async search(filter: AuditSearchFilter, limit: number, offset: number, tx: DbExecutor = db) {
    const conditions: SQL[] = [];
    if (filter.actorUserId) conditions.push(eq(auditLogs.actorUserId, filter.actorUserId));
    if (filter.projectId) conditions.push(eq(auditLogs.projectId, filter.projectId));
    if (filter.entityType) conditions.push(eq(auditLogs.entityType, filter.entityType));
    if (filter.action) conditions.push(eq(auditLogs.action, filter.action));
    if (filter.from) conditions.push(gte(auditLogs.occurredAt, filter.from));
    if (filter.to) conditions.push(lt(auditLogs.occurredAt, filter.to));
    if (filter.q) {
      const like = `%${filter.q.replace(/[%_\\]/g, (c) => `\\${c}`)}%`;
      const match = or(ilike(auditLogs.action, like), ilike(auditLogs.entityType, like), ilike(auditLogs.reason, like), ilike(users.fullName, like));
      if (match) conditions.push(match);
    }
    const where = conditions.length > 0 ? and(...conditions) : undefined;

    const rows = await tx
      .select({
        id: auditLogs.id,
        occurredAt: auditLogs.occurredAt,
        actorUserId: auditLogs.actorUserId,
        actorName: users.fullName,
        action: auditLogs.action,
        entityType: auditLogs.entityType,
        entityId: auditLogs.entityId,
        projectId: auditLogs.projectId,
        projectReference: projects.reference,
        projectName: projects.name,
        previousValue: auditLogs.previousValue,
        newValue: auditLogs.newValue,
        reason: auditLogs.reason,
        requestId: auditLogs.requestId,
      })
      .from(auditLogs)
      .leftJoin(users, eq(users.id, auditLogs.actorUserId))
      .leftJoin(projects, eq(projects.id, auditLogs.projectId))
      .where(where)
      .orderBy(desc(auditLogs.occurredAt), desc(auditLogs.id))
      .limit(limit)
      .offset(offset);
    const [count] = await tx
      .select({ n: sql<number>`count(*)::int` })
      .from(auditLogs)
      .leftJoin(users, eq(users.id, auditLogs.actorUserId))
      .where(where);
    return { rows, total: count?.n ?? 0 };
  },

  /** The kinds of action and record there are entries for, to fill the filter lists. */
  async facets(tx: DbExecutor = db) {
    const actions = await tx.selectDistinct({ value: auditLogs.action }).from(auditLogs).orderBy(auditLogs.action);
    const entityTypes = await tx.selectDistinct({ value: auditLogs.entityType }).from(auditLogs).orderBy(auditLogs.entityType);
    return { actions: actions.map((r) => r.value), entityTypes: entityTypes.map((r) => r.value) };
  },
};
