'use client';

import Link from 'next/link';

import { Modal } from '@/components/ui/Modal';
import { changesOf, humanizeAction, humanizeKind } from '@/lib/audit';
import { formatDateTime } from '@/lib/format';
import type { ApiAuditEntry } from '@/types/api';

/** One entry of the audit trail: who, when, what, and exactly what changed. */
export function AuditEntryDialog({ entry, onClose }: { entry: ApiAuditEntry; onClose: () => void }) {
  const changes = changesOf(entry.previousValue, entry.newValue);
  return (
    <Modal title={humanizeAction(entry.action)} onClose={onClose}>
      <dl className="grid grid-cols-[7rem_1fr] gap-x-3 gap-y-2 text-sm">
        <dt className="text-muted-foreground">When</dt>
        <dd>{formatDateTime(entry.occurredAt)}</dd>
        <dt className="text-muted-foreground">Who</dt>
        <dd>{entry.actorName ?? 'System'}</dd>
        <dt className="text-muted-foreground">Record</dt>
        <dd>{humanizeKind(entry.entityType)} <span className="font-mono text-xs text-muted-foreground">{entry.entityId}</span></dd>
        {entry.projectId && (
          <>
            <dt className="text-muted-foreground">Project</dt>
            <dd><Link href={`/projects/${entry.projectId}`} className="text-info hover:underline">{entry.projectReference} {entry.projectName}</Link></dd>
          </>
        )}
        {entry.reason && (
          <>
            <dt className="text-muted-foreground">Reason</dt>
            <dd>{entry.reason}</dd>
          </>
        )}
      </dl>

      <h3 className="mt-4 mb-1 text-sm font-bold">What changed</h3>
      {changes.length === 0 ? (
        <p className="text-sm text-muted-foreground">No before and after values were recorded for this action.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="text-xs text-muted-foreground"><th className="py-1 pr-3">Field</th><th className="py-1 pr-3">Before</th><th className="py-1">After</th></tr>
            </thead>
            <tbody>
              {changes.map((c) => (
                <tr key={c.field} className="border-t border-border align-top">
                  <td className="py-1.5 pr-3 font-semibold">{c.field}</td>
                  <td className="py-1.5 pr-3 break-words text-danger">{c.before || '—'}</td>
                  <td className="py-1.5 break-words text-success">{c.after || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {entry.requestId && <p className="mt-4 text-xs text-muted-foreground">Request {entry.requestId}</p>}
      <div className="mt-4 flex justify-end border-t border-border pt-4">
        <button type="button" onClick={onClose} className="pcpc-btn pcpc-btn-primary min-h-11">Close</button>
      </div>
    </Modal>
  );
}
