'use client';

import { useState } from 'react';

import { EvidencePicker } from '@/components/sim/EvidencePicker';
import { EntryFiles } from '@/components/sim/SimEntries';
import { errorMessage } from '@/lib/errors';
import { useAttachments, useRemoveEvidence, useUploadEvidence } from '@/lib/queries';
import { useSave } from '@/lib/use-save';
import type { ApiAttachment } from '@/types/api';

/**
 * The photographs and files that back an instruction up: the contractor's proof of finished work, and the clerk of works' own
 * evidence from site. A verifier must have attached their own evidence before they can verify, so the picker sits right here.
 */
export function InstructionEvidence({ projectId, instructionId, canAttach, currentUserId }: { projectId: string; instructionId: string; canAttach: boolean; currentUserId?: string }) {
  const files = useAttachments(projectId, 'instruction', instructionId);
  const upload = useUploadEvidence(projectId);
  const removeFile = useRemoveEvidence(projectId);
  const save = useSave();
  const [pending, setPending] = useState<File[]>([]);

  async function attach(): Promise<void> {
    const chosen = pending;
    await save(async () => {
      const failed: string[] = [];
      for (const file of chosen) {
        try {
          await upload.mutateAsync({ entityType: 'instruction', entityId: instructionId, file });
        } catch (error) {
          failed.push(`${file.name} (${errorMessage(error)})`);
        }
      }
      setPending(failed.length > 0 ? chosen.filter((file) => failed.some((entry) => entry.startsWith(file.name))) : []);
      await files.refetch();
      if (failed.length > 0) return { warning: `${chosen.length - failed.length} of ${chosen.length} files attached. Did not upload: ${failed.join('; ')}.` };
    }, chosen.length === 1 ? 'Evidence attached.' : 'Files attached.');
  }

  const list = files.data ?? [];
  // Only the person who attached a file can take it back, and only while it has not been handed on (the server holds that rule and says why not).
  const mine = list.filter((file) => file.uploadedBy === currentUserId);
  async function takeBack(file: ApiAttachment): Promise<void> {
    try {
      await save(async () => {
        await removeFile.mutateAsync({ id: file.id, entityType: 'instruction', entityId: instructionId });
      }, 'File removed.');
    } catch {
      // The reason has been shown to the person already.
    }
  }
  if (!canAttach && list.length === 0) return null;
  return (
    <section aria-label="Sketches, photos and files" className="space-y-2">
      <div className="pcpc-eyebrow">Sketches, photos and files</div>
      {list.length === 0 ? <p className="text-xs text-muted-foreground">Nothing attached yet.</p> : <EntryFiles projectId={projectId} files={list} {...(canAttach && currentUserId && mine.length > 0 ? { onRemove: (file: ApiAttachment) => { if (file.uploadedBy === currentUserId) void takeBack(file); } } : {})} />}
      {canAttach && (
        <div className="space-y-2">
          <EvidencePicker label="Add your photos or files" files={pending} onChange={setPending} />
          {pending.length > 0 && (
            <button type="button" className="pcpc-btn pcpc-btn-secondary min-h-11 text-xs" onClick={() => void attach()}>
              {`Attach ${pending.length} file${pending.length === 1 ? '' : 's'}`}
            </button>
          )}
        </div>
      )}
    </section>
  );
}
