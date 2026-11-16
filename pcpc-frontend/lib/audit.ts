/**
 * lib/audit.ts
 *
 * Reading the audit trail as a person would: plain names for actions, what changed in an entry, and a spreadsheet export.
 */
import type { ApiAuditEntry } from '@/types/api';

/** "user.system_role_granted" becomes "User system role granted". */
export function humanizeAction(action: string): string {
  const text = action.replace(/[._]+/g, ' ').trim();
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export const humanizeKind = (entityType: string) => humanizeAction(entityType).toLowerCase();

export interface Change {
  field: string;
  before: string;
  after: string;
}

const show = (value: unknown): string => (value === undefined || value === null ? '' : typeof value === 'string' ? value : JSON.stringify(value));

/** What differs between the earlier and the later value. Whole values are shown when they are not both records. */
export function changesOf(previous: unknown, next: unknown): Change[] {
  const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
  if (isRecord(previous) || isRecord(next)) {
    const a = isRecord(previous) ? previous : {};
    const b = isRecord(next) ? next : {};
    return [...new Set([...Object.keys(a), ...Object.keys(b)])]
      .filter((key) => JSON.stringify(a[key]) !== JSON.stringify(b[key]))
      .map((key) => ({ field: key, before: show(a[key]), after: show(b[key]) }));
  }
  if (previous === null || previous === undefined) return next === null || next === undefined ? [] : [{ field: 'value', before: '', after: show(next) }];
  return [{ field: 'value', before: show(previous), after: show(next) }];
}

/** A spreadsheet cell that cannot run as a formula when opened. */
function cell(value: unknown): string {
  let text = show(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function auditCsv(entries: ApiAuditEntry[]): string {
  const header = ['When', 'Person', 'Action', 'Kind of record', 'Record id', 'Project', 'Reason', 'Before', 'After', 'Request id'];
  const rows = entries.map((e) => [
    e.occurredAt,
    e.actorName ?? 'System',
    e.action,
    e.entityType,
    e.entityId,
    e.projectReference ? `${e.projectReference} ${e.projectName ?? ''}`.trim() : '',
    e.reason ?? '',
    e.previousValue === null ? '' : JSON.stringify(e.previousValue),
    e.newValue === null ? '' : JSON.stringify(e.newValue),
    e.requestId ?? '',
  ]);
  return [header, ...rows].map((row) => row.map(cell).join(',')).join('\r\n');
}
