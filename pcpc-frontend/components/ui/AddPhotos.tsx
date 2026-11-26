'use client';

import { useState } from 'react';

import { Modal } from '@/components/ui/Modal';
import { PhotoField } from '@/components/ui/PhotoField';
import { errorMessage } from '@/lib/errors';
import { useUploadEvidence } from '@/lib/queries';
import { runPool } from '@/lib/upload-queue';

type Target = 'observation' | 'suggestion' | 'progress_report';

/**
 * "Add photos" on a record that is already saved: the same photo picker (with an optional tagline for each photo) as when the record was
 * written. Photos go up a few at a time; one that fails stays in the list so it can be tried again, and the others are kept. The server
 * decides who may add and when (an observation on a closed inspection takes no more files).
 */
export function AddPhotos({ projectId, entityType, entityId, reference }: { projectId: string; entityType: Target; entityId: string; reference: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" aria-label={`Add photos to ${reference}`} onClick={() => setOpen(true)} className="pcpc-btn pcpc-btn-secondary min-h-11 text-xs">
        Add photos
      </button>
      {open && <AddPhotosDialog projectId={projectId} entityType={entityType} entityId={entityId} reference={reference} onClose={() => setOpen(false)} />}
    </>
  );
}

function AddPhotosDialog({ projectId, entityType, entityId, reference, onClose }: { projectId: string; entityType: Target; entityId: string; reference: string; onClose: () => void }) {
  const upload = useUploadEvidence(projectId);
  const [photos, setPhotos] = useState<File[]>([]);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (saving || photos.length === 0) return;
    setSaving(true);
    setProblem(null);
    const failed = await runPool(photos, (file) => upload.mutateAsync({ entityType, entityId, file }).then(() => undefined));
    setSaving(false);
    if (failed.length === 0) return onClose();
    // Keep only the ones that did not go up, so pressing the button again retries just those.
    setPhotos(failed.map(({ item }) => item));
    setProblem(`${failed.length} of ${photos.length} photos did not upload. ${errorMessage(failed[0]!.error)}`);
  }

  return (
    <Modal title={`Add photos to ${reference}`} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <PhotoField label="Photos" files={photos} onChange={setPhotos} hint="Take photos with the camera or choose several from the gallery. A short tagline for each is optional." />
        {problem && <p role="alert" className="text-xs font-semibold text-danger">{problem}</p>}
        <div className="flex justify-end gap-2 border-t border-border pt-4">
          <button type="button" onClick={onClose} className="pcpc-btn pcpc-btn-secondary min-h-11">Cancel</button>
          <button type="submit" disabled={saving || photos.length === 0} className="pcpc-btn pcpc-btn-primary min-h-11 disabled:opacity-60">
            {saving ? 'Uploading…' : photos.length > 1 ? `Upload ${photos.length} photos` : 'Upload photo'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
