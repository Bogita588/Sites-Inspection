'use client';

import { announceIssued } from '@/lib/instruction-emails';
import type { InstructionFormData } from '@/components/inspection/NewInstructionDialog';
import type { ObservationFormData } from '@/components/inspection/NewObservationDialog';
import { errorMessage } from '@/lib/errors';
import { runPool } from '@/lib/upload-queue';
import type { InstructionEdit } from '@/components/inspection/EditInstructionDialog';
import { useAmendInstruction, useCreateInstruction, useCreateObservation, useTransitionInstruction, useUpdateInstructionDraft, useUpdateObservation, useUploadEvidence } from '@/lib/queries';
import { useSave } from '@/lib/use-save';
import type { Discipline, Observation, SiteInstruction } from '@/types/view';

/**
 * Writing in the Site Instruction Book: logging and editing observations, issuing instructions. One set of actions, used by the
 * Observations page, the Instructions page and a Site Instruction Manual page, so the same dialog does the same thing wherever it opens.
 * Each action says what happened and, when it fails, throws so the dialog stays open with everything typed.
 */
export function useRecordActions(projectId: string, disciplines: Discipline[]) {
  const save = useSave();
  const createObservation = useCreateObservation(projectId);
  const updateObservation = useUpdateObservation(projectId);
  const createInstruction = useCreateInstruction(projectId);
  const transition = useTransitionInstruction(projectId);
  const amend = useAmendInstruction(projectId);
  const updateDraft = useUpdateInstructionDraft(projectId);
  const upload = useUploadEvidence(projectId);
  const keyOf = (disciplineId: string | undefined) => (disciplineId ? disciplines.find((discipline) => discipline.id === disciplineId)?.key : undefined);

  return {
    logObservation: ({ description, disciplineId, locationText, siteVisitId, photos }: ObservationFormData) =>
      save(async () => {
        const created = await createObservation.mutateAsync({
          description,
          ...(locationText ? { locationText } : {}),
          ...(siteVisitId ? { siteVisitId } : {}),
          ...(keyOf(disciplineId) ? { disciplineKey: keyOf(disciplineId)! } : {}),
        });
        if (photos && photos.length > 0) {
          // Up to three at a time; one that fails does not stop the others.
          const failed = await runPool(photos, (file) => upload.mutateAsync({ entityType: 'observation', entityId: created.id, file }).then(() => undefined));
          if (failed.length > 0) {
            const names = failed.map(({ item }) => item.name).join(', ');
            const what = photos.length === 1 ? 'its photo did not upload' : `${failed.length} of ${photos.length} photos did not upload (${names})`;
            return { warning: `${created.reference} was saved, but ${what}. ${errorMessage(failed[0]!.error)}` };
          }
        }
      }, 'Observation recorded.'),

    /** Edits an observation. It is marked as edited, and the change is kept in its history. */
    editObservation: (observation: Observation, { description, disciplineId, locationText, reason }: ObservationFormData) =>
      save(
        async () =>
          void (await updateObservation.mutateAsync({
            id: observation.id,
            expectedVersion: observation.version,
            description,
            locationText: locationText ?? null,
            disciplineKey: keyOf(disciplineId) ?? null,
            ...(reason ? { reason } : {}),
          })),
        'Observation edited.',
      ),

    /** Edits an instruction: a draft directly, an issued one (not yet acknowledged) with a reason, and it is marked as edited. */
    editInstruction: (instruction: SiteInstruction, { reason, expectedVersion, ...fields }: InstructionEdit) =>
      save(
        async () =>
          void (instruction.status === 'draft'
            ? await updateDraft.mutateAsync({ id: instruction.id, expectedVersion, ...fields })
            : await amend.mutateAsync({ id: instruction.id, expectedVersion, reason, ...fields })),
        instruction.status === 'draft' ? 'Draft saved.' : 'Instruction edited. The contractor sees what changed and why.',
      ),

    /**
     * Writes an instruction, and issues it when asked. One at a time the prepared-email panel opens for it; written in a batch (from a
     * manual page) the caller turns that off with `announce: false` and is told which were issued through `onIssued`.
     */
    issueInstruction: ({ title, body, instructionType, followsInstructionId, dueDate, disciplineId, siteVisitId, observationId, suggestionId, assignedProjectOrganisationId, issueImmediately, sketches }: InstructionFormData, options: { announce?: boolean; onIssued?: (issued: { id: string; reference: string }) => void } = {}) =>
      save(async () => {
        const created = await createInstruction.mutateAsync({
          body,
          instructionType,
          dueDate,
          ...(title ? { title } : {}),
          ...(followsInstructionId ? { followsInstructionId } : {}),
          ...(siteVisitId ? { siteVisitId } : {}),
          ...(observationId ? { observationId } : {}),
          ...(suggestionId ? { suggestionId } : {}),
          ...(assignedProjectOrganisationId ? { assignedProjectOrganisationId } : {}),
          ...(keyOf(disciplineId) ? { disciplineKey: keyOf(disciplineId)! } : {}),
        });
        // The sketches go up while it is still a draft, so they are part of it when it is issued. If one does not go up, the instruction is
        // kept as a draft rather than handed to the contractor without its sketch.
        if (sketches && sketches.length > 0) {
          const failed = await runPool(sketches, (file) => upload.mutateAsync({ entityType: 'instruction', entityId: created.id, file }).then(() => undefined));
          if (failed.length > 0) {
            const what = sketches.length === 1 ? 'its sketch did not upload' : `${failed.length} of ${sketches.length} sketches did not upload`;
            const why = errorMessage(failed[0]!.error);
            return { warning: `${created.reference} was saved as a draft, but ${what}. ${/[.!?]$/.test(why) ? why : `${why}.`} Open it, add the sketch again and issue it.` };
          }
        }
        if (issueImmediately) {
          try {
            await transition.mutateAsync({ instructionId: created.id, to: 'issued' });
            options.onIssued?.({ id: created.id, reference: created.reference });
            if (options.announce !== false) announceIssued(created.id);
          } catch {
            return { warning: `${created.reference} was saved as a draft, but could not be issued. Open it and issue it again.` };
          }
        }
      }, issueImmediately ? 'Instruction issued.' : 'Draft saved.'),
  };
}
