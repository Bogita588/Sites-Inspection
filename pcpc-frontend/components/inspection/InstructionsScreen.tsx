'use client';

import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useState } from 'react';

import { InstructionsView, type InstructionsMode } from '@/components/inspection/InstructionsView';
import { LoadFailed } from '@/components/inspection/PageStates';
import { LoadingBlock } from '@/components/ui/Spinner';
import { useInspectionData, useInstructionDetail } from '@/lib/inspection-data';
import { usePersona } from '@/lib/persona';
import { useAddResponse, useAmendInstruction, useCreateInstruction, useTransitionInstruction } from '@/lib/queries';
import { useSave } from '@/lib/use-save';

/** The instructions of a project, in the place they are shown: written in Site inspection, acted on in Progress. */
export function InstructionsScreen({ mode }: { mode: InstructionsMode }) {
  // useSearchParams needs a Suspense boundary above it.
  return (
    <Suspense fallback={<LoadingBlock label="Loading instructions" />}>
      <InstructionsBody mode={mode} />
    </Suspense>
  );
}

function InstructionsBody({ mode }: { mode: InstructionsMode }) {
  const { projectId } = useParams<{ projectId: string }>();
  const router = useRouter();
  const search = useSearchParams();
  const persona = usePersona(projectId);
  const data = useInspectionData(projectId);
  const save = useSave();
  const createInstruction = useCreateInstruction(projectId);
  const amendInstruction = useAmendInstruction(projectId);
  const transition = useTransitionInstruction(projectId);
  const addResponse = useAddResponse(projectId);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = useInstructionDetail(projectId, data.instructions.find((i) => i.id === selectedId), data.lookups);

  // "Issue an instruction from this observation" arrives as ?observation=<id>. Use it once.
  const fromObservationId = search.get('observation');
  const [usedObservationId, setUsedObservationId] = useState<string | null>(null);
  const fromObservation = fromObservationId && fromObservationId !== usedObservationId ? data.observations.find((o) => o.id === fromObservationId) ?? null : null;
  const clearFromObservation = useCallback(() => {
    setUsedObservationId(fromObservationId);
    router.replace(`/projects/${projectId}/instructions`);
  }, [fromObservationId, projectId, router]);

  if (data.isPending || !persona) return <LoadingBlock label="Loading instructions" />;
  if (data.isError || !data.project) return <LoadFailed what="instructions" onRetry={() => void data.refetch()} />;

  return (
    <InstructionsView
      mode={mode}
      project={data.project}
      instructions={data.instructions}
      siteVisits={data.visits}
      observations={data.observations}
      disciplines={data.disciplines}
      activePersona={persona}
      selectedInstruction={selected ?? null}
      onSelectInstruction={(instruction) => setSelectedId(instruction.id)}
      onClearSelectedInstruction={() => setSelectedId(null)}
      onSelectVisit={() => router.push(`/projects/${projectId}/sim`)}
      onSelectObservation={() => router.push(`/projects/${projectId}/observations`)}
      initialObservationToInstruct={fromObservation}
      onClearInitialObservationToInstruct={clearFromObservation}
      onCreateInstruction={({ title, body, instructionType, affectsBoq, followsInstructionId, dueDate, disciplineId, siteVisitId, observationId, assignedProjectOrganisationId, visibility, issueImmediately }) =>
        save(async () => {
          const created = await createInstruction.mutateAsync({
            title,
            body,
            instructionType,
            affectsBoq,
            followsInstructionId,
            dueDate,
            siteVisitId,
            observationId,
            assignedProjectOrganisationId,
            visibility,
            disciplineKey: data.disciplines.find((d) => d.id === disciplineId)?.key,
          });
          if (issueImmediately) {
            try {
              await transition.mutateAsync({ instructionId: created.id, to: 'issued' });
            } catch {
              return { warning: `${created.reference} was saved as a draft, but could not be issued. Open it and issue it again.` };
            }
          }
        }, issueImmediately ? 'Instruction issued.' : 'Draft saved.')
      }
      onAmendInstruction={(id, edit) => save(async () => void (await amendInstruction.mutateAsync({ id, ...edit })), 'Instruction edited. The contractor sees what changed and why.')}
      onTransitionInstruction={(instructionId, to, comment) =>
        save(async () => void (await transition.mutateAsync({ instructionId, to, comment: comment?.trim() || undefined })), 'Instruction updated.')
      }
      onAddResponse={(instructionId, kind, body) =>
        save(async () => void (await addResponse.mutateAsync({ instructionId, kind, body })), 'Reply sent.')
      }
    />
  );
}
