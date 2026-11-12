'use client';

import { useParams } from 'next/navigation';
import { useState } from 'react';

import { LoadFailed } from '@/components/inspection/PageStates';
import { CloseInspectionDialog } from '@/components/sim/CloseInspectionDialog';
import { SimEntryForm } from '@/components/sim/SimEntryForm';
import { SimPageView } from '@/components/sim/SimPageView';
import { LoadingBlock } from '@/components/ui/Spinner';
import { toInstruction, toObservation, toSiteVisit } from '@/lib/adapters';
import { errorMessage } from '@/lib/errors';
import { sourceLabel } from '@/lib/format';
import { useInspectionData } from '@/lib/inspection-data';
import { usePersona } from '@/lib/persona';
import { canDo } from '@/lib/portal';
import { useSaveSimEntries, useSimPage, useUploadEvidence, useVisitActions } from '@/lib/queries';
import { buildPayload, describeSaved, uploadsFor, writableKinds, type Draft } from '@/lib/sim';
import { useSave } from '@/lib/use-save';
import type { SimSaveResult } from '@/types/api';

export default function SimPageRoute() {
  const { projectId, visitId } = useParams<{ projectId: string; visitId: string }>();
  const persona = usePersona(projectId);
  const data = useInspectionData(projectId);
  const page = useSimPage(projectId, visitId);
  const saveEntries = useSaveSimEntries(projectId, visitId);
  const upload = useUploadEvidence(projectId);
  const visits = useVisitActions(projectId);
  const save = useSave();
  const [formOpen, setFormOpen] = useState(false);
  const [closing, setClosing] = useState(false);

  if (data.isPending || page.isPending || !persona) return <LoadingBlock label="Loading the SIM page" />;
  if (page.isError || data.isError || !data.project || !data.lookups) return <LoadFailed what="this SIM page" onRetry={() => void page.refetch()} />;

  const lookups = data.lookups;
  const session = persona.session;
  const { kinds, mayIssue } = writableKinds(session, projectId);
  const disciplineNames = new Map(data.disciplines.map((discipline) => [discipline.key, discipline.name]));

  /** Saves the whole entry, then sends each card's files to the record created from it. A failed file never undoes the entry. */
  async function saveDrafts(drafts: Draft[]): Promise<void> {
    let result: SimSaveResult | null = null;
    await save(async () => {
      result = await saveEntries.mutateAsync(buildPayload(drafts));
      const failed: string[] = [];
      for (const pending of uploadsFor(drafts, result)) {
        try {
          await upload.mutateAsync({ entityType: pending.entityType, entityId: pending.entityId, file: pending.file });
        } catch (error) {
          failed.push(`${pending.reference}: ${pending.file.name} (${errorMessage(error)})`);
        }
      }
      if (failed.length > 0) return { warning: `${describeSaved(result)} But ${failed.length === 1 ? 'a file' : `${failed.length} files`} did not upload: ${failed.join('; ')}.` };
    }, () => (result ? describeSaved(result) : 'Saved to the SIM page.'));
  }

  async function addFiles(files: File[], options: { simPage: boolean; pageNumber?: number }): Promise<void> {
    await save(async () => {
      const failed: string[] = [];
      for (const file of files) {
        try {
          await upload.mutateAsync({
            entityType: 'site_visit',
            entityId: visitId,
            file,
            options: options.simPage ? { kind: 'sim_page', ...(options.pageNumber ? { simPageNumber: options.pageNumber } : {}) } : {},
          });
        } catch (error) {
          failed.push(`${file.name} (${errorMessage(error)})`);
        }
      }
      if (failed.length > 0) return { warning: `${files.length - failed.length} of ${files.length} files attached. Did not upload: ${failed.join('; ')}.` };
    }, files.length === 1 ? 'File attached to the page.' : 'Files attached to the page.');
  }

  return (
    <>
      <SimPageView
        projectId={projectId}
        visit={toSiteVisit(page.data.visit, lookups)}
        canWrite={page.data.canWrite}
        canClose={page.data.canClose}
        lockedReason={page.data.lockedReason}
        observations={page.data.entries.observations.map((entry) => toObservation(entry, lookups))}
        instructions={page.data.entries.instructions.map((entry) => toInstruction(entry, lookups))}
        sourceOf={(key) => sourceLabel(key, key ? disciplineNames.get(key) : undefined)}
        files={page.data.files}
        entryFiles={page.data.attachments ?? {}}
        sections={{ observations: canDo(session, 'site_visit:view', projectId), instructions: canDo(session, 'instruction:view', projectId) }}
        onAdd={() => setFormOpen(true)}
        onCloseInspection={() => setClosing(true)}
        onAddFiles={addFiles}
      />
      {formOpen && (
        <SimEntryForm
          visitReference={page.data.visit.reference}
          kinds={kinds}
          mayIssue={mayIssue}
          disciplines={data.disciplines}
          organisations={data.project.organisations}
          onSave={saveDrafts}
          onClose={() => setFormOpen(false)}
        />
      )}
      {closing && (
        <CloseInspectionDialog
          reference={page.data.visit.reference}
          members={data.members}
          onClose={() => setClosing(false)}
          onConfirm={async (attendedUserIds) => save(async () => void (await visits.close.mutateAsync({ visitId, attendedUserIds })), 'Inspection closed.')}
        />
      )}
    </>
  );
}
