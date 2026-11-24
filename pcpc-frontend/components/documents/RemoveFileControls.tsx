'use client';

import { useState } from 'react';

import { LoadFailed } from '@/components/inspection/PageStates';
import { Field } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Modal';
import { LoadingBlock } from '@/components/ui/Spinner';
import { formatDate } from '@/lib/format';
import { useRemovedFiles, useRestoreFile, useTakeDownFile } from '@/lib/queries';
import { useSave } from '@/lib/use-save';

/** A manager takes a file down. It says why, and the file can be brought back for 30 days. */
export function TakeDownButton({ projectId, fileId, filename }: { projectId: string; fileId: string; filename: string }) {
  const save = useSave();
  const takeDown = useTakeDownFile(projectId);
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (saving || reason.trim().length < 3) return;
    setSaving(true);
    try {
      await save(async () => void (await takeDown.mutateAsync({ id: fileId, reason: reason.trim() })), 'File removed. You can bring it back for 30 days.');
      setOpen(false);
    } catch {
      // The reason was shown. The form stays open.
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <button type="button" aria-label={`Remove ${filename}`} onClick={() => setOpen(true)} className="pcpc-btn min-h-11 text-xs">Remove</button>
      {open && (
        <Modal title={`Remove ${filename}`} onClose={() => setOpen(false)}>
          <form onSubmit={submit} className="space-y-4">
            <p className="text-sm">It disappears from the record and from the folders. You can bring it back from Recently removed for 30 days, then it is erased.</p>
            <Field label="Why is it being removed?" required>
              <textarea value={reason} onChange={(e) => setReason(e.target.value)} className="pcpc-input" rows={3} maxLength={500} required minLength={3} />
            </Field>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setOpen(false)} className="pcpc-btn min-h-11">Cancel</button>
              <button type="submit" disabled={saving || reason.trim().length < 3} className="pcpc-btn pcpc-btn-primary min-h-11 disabled:opacity-60">{saving ? 'Removing…' : 'Remove file'}</button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}

/** What was taken down in the last 30 days, with a button to bring each file back. */
export function RecentlyRemoved({ projectId }: { projectId: string }) {
  const save = useSave();
  const removed = useRemovedFiles(projectId);
  const restore = useRestoreFile(projectId);
  const [busy, setBusy] = useState<string | null>(null);

  if (removed.isPending) return <LoadingBlock label="Loading removed files" />;
  if (removed.isError) return <LoadFailed what="removed files" onRetry={() => void removed.refetch()} />;
  if (removed.data.length === 0) return <p className="text-sm text-muted-foreground">Nothing has been removed in the last 30 days.</p>;

  return (
    <ul aria-label="Recently removed" className="space-y-2">
      {removed.data.map((f) => (
        <li key={f.id} className="pcpc-card flex flex-wrap items-center justify-between gap-3 p-3">
          <div className="min-w-0">
            <p className="truncate font-semibold">{f.originalFilename}</p>
            <p className="text-xs text-muted-foreground">Attached by {f.uploadedByName}. Removed {formatDate(f.deletedAt)}. Can come back until {formatDate(f.restorableUntil)}.</p>
          </div>
          <button
            type="button"
            disabled={busy === f.id}
            aria-label={`Restore ${f.originalFilename}`}
            onClick={() => {
              setBusy(f.id);
              void save(async () => void (await restore.mutateAsync({ id: f.id })), 'File restored.').catch(() => undefined).finally(() => setBusy(null));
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
