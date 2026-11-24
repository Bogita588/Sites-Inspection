'use client';

import { useState } from 'react';

import { LoadFailed } from '@/components/inspection/PageStates';
import { Field } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Modal';
import { LoadingBlock } from '@/components/ui/Spinner';
import { formatDate } from '@/lib/format';
import { canDo } from '@/lib/portal';
import { useRemoveRecord, useRemovedRecords, useRestoreRecord } from '@/lib/queries';
import { useOptionalSession } from '@/lib/session';
import { useSave } from '@/lib/use-save';

type Kind = 'observation' | 'suggestion';

/**
 * For the Project Lead and the project manager: takes an observation or a suggestion off the project, with a reason. Shows nothing to
 * anyone else, so it can sit in any entry without being passed a permission.
 */
export function RemoveRecordButton({ projectId, kind, id, reference, wrapClass }: { projectId: string; kind: Kind; id: string; reference: string; wrapClass?: string }) {
  const session = useOptionalSession()?.session ?? null;
  if (!canDo(session, 'project:edit', projectId)) return null;
  const button = <RemoveRecordDialogButton projectId={projectId} kind={kind} id={id} reference={reference} />;
  return wrapClass ? <div className={wrapClass}>{button}</div> : button;
}

function RemoveRecordDialogButton({ projectId, kind, id, reference }: { projectId: string; kind: Kind; id: string; reference: string }) {
  const save = useSave();
  const remove = useRemoveRecord(projectId);
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (saving || reason.trim().length < 3) return;
    setSaving(true);
    try {
      await save(async () => void (await remove.mutateAsync({ kind, id, reason: reason.trim() })), `${reference} removed. You can bring it back from Recently removed.`);
      setOpen(false);
    } catch {
      // The reason was shown. The form stays open.
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <button type="button" aria-label={`Remove ${reference}`} onClick={() => setOpen(true)} className="pcpc-btn min-h-11 text-xs">Remove</button>
      {open && (
        <Modal title={`Remove ${reference}`} onClose={() => setOpen(false)}>
          <form onSubmit={submit} className="space-y-4">
            <p className="text-sm">It disappears from the page and the lists, with its photos. Nothing is erased: you can bring it back from Recently removed on the Docs tab. One that an instruction was written from cannot be removed.</p>
            <Field label="Why is it being removed?" required>
              <textarea value={reason} onChange={(e) => setReason(e.target.value)} className="pcpc-input" rows={3} maxLength={500} required minLength={3} />
            </Field>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setOpen(false)} className="pcpc-btn min-h-11">Cancel</button>
              <button type="submit" disabled={saving || reason.trim().length < 3} className="pcpc-btn pcpc-btn-primary min-h-11 disabled:opacity-60">{saving ? 'Removing…' : `Remove ${kind}`}</button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}

/** The observations and suggestions taken off the project, each with a button to bring it back. */
export function RecentlyRemovedRecords({ projectId }: { projectId: string }) {
  const save = useSave();
  const removed = useRemovedRecords(projectId);
  const restore = useRestoreRecord(projectId);
  const [busy, setBusy] = useState<string | null>(null);

  if (removed.isPending) return <LoadingBlock label="Loading removed notes" />;
  if (removed.isError) return <LoadFailed what="removed notes" onRetry={() => void removed.refetch()} />;
  if (removed.data.length === 0) return <p className="text-sm text-muted-foreground">No observation or suggestion has been removed.</p>;

  return (
    <ul aria-label="Removed observations and suggestions" className="space-y-2">
      {removed.data.map((r) => (
        <li key={r.id} className="pcpc-card flex flex-wrap items-center justify-between gap-3 p-3">
          <div className="min-w-0">
            <p className="font-semibold">{r.reference} <span className="text-xs font-normal text-muted-foreground">{r.kind === 'observation' ? 'Observation' : 'Suggestion'}</span></p>
            <p className="line-clamp-2 text-sm">{r.description}</p>
            <p className="text-xs text-muted-foreground">Written by {r.recordedByName}. Removed {formatDate(r.deletedAt)}.</p>
          </div>
          <button
            type="button"
            disabled={busy === r.id}
            aria-label={`Restore ${r.reference}`}
            onClick={() => {
              setBusy(r.id);
              void save(async () => void (await restore.mutateAsync({ kind: r.kind, id: r.id })), `${r.reference} restored.`).catch(() => undefined).finally(() => setBusy(null));
            }}
            className="pcpc-btn pcpc-btn-secondary min-h-11 disabled:opacity-60"
          >
            Restore
          </button>
        </li>
      ))}
    </ul>
  );
}
