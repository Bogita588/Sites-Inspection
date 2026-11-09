/** One audit entry. Written in the same transaction as the change it records. */
export interface AuditEntryInput {
  /** Null for system actions. */
  actorUserId: string | null;
  /** Dotted action name, e.g. `project.created`. */
  action: string;
  entityType: string;
  entityId: string;
  projectId?: string | null;
  previousValue?: unknown;
  newValue?: unknown;
  reason?: string | null;
  requestId?: string | null;
  metadata?: Record<string, unknown> | null;
}

export interface AuditEntry {
  id: string;
  occurredAt: Date;
  actorUserId: string | null;
  action: string;
  entityType: string;
  entityId: string;
  projectId: string | null;
  previousValue: unknown;
  newValue: unknown;
  reason: string | null;
  requestId: string | null;
  metadata: unknown;
}

export interface AuditLogFilter {
  projectId?: string;
  /** Filter by one entity (type and id together). */
  entity?: { type: string; id: string };
  actorUserId?: string;
  /** Inclusive lower bound on occurred_at. */
  from?: Date;
  /** Exclusive upper bound on occurred_at. */
  to?: Date;
}

export interface PageRequest {
  limit?: number;
  offset?: number;
}

export interface AuditLogPage {
  items: AuditEntry[];
  limit: number;
  offset: number;
}
