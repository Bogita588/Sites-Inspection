'use client';

import { errorMessage } from '@/lib/errors';
import { useCreateSuggestion, useDecideSuggestion, useUploadEvidence } from '@/lib/queries';
import { useSave } from '@/lib/use-save';
import { runPool } from '@/lib/upload-queue';
import type { SuggestionStatus } from '@/types/api';

export interface SuggestionFormData {
  description: string;
  locationText?: string;
  siteVisitId?: string;
  /** Required when PLENG writes it for the client. */
  onBehalfOfName?: string;
  photos?: File[];
}

/** Writing a suggestion (with its photos) and deciding one. Each says what happened and throws on failure so a dialog stays open. */
export function useSuggestionActions(projectId: string) {
  const save = useSave();
  const create = useCreateSuggestion(projectId);
  const decide = useDecideSuggestion(projectId);
  const upload = useUploadEvidence(projectId);

  return {
    write: ({ photos, ...body }: SuggestionFormData) =>
      save(async () => {
        const created = await create.mutateAsync(body);
        if (photos && photos.length > 0) {
          const failed = await runPool(photos, (file) => upload.mutateAsync({ entityType: 'suggestion', entityId: created.id, file }).then(() => undefined));
          if (failed.length > 0) {
            const what = photos.length === 1 ? 'its photo did not upload' : `${failed.length} of ${photos.length} photos did not upload`;
            return { warning: `${created.reference} was saved, but ${what}. ${errorMessage(failed[0]!.error)}` };
          }
        }
      }, 'Suggestion sent.'),

    decide: (id: string, decision: Exclude<SuggestionStatus, 'submitted'>, reason?: string) =>
      save(async () => void (await decide.mutateAsync({ id, decision, ...(reason ? { reason } : {}) })), `Suggestion ${decision}.`),
  };
}
