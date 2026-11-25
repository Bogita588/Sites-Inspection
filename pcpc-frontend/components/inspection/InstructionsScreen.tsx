'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useState } from 'react';

import { InstructionsView, type InstructionsMode } from '@/components/inspection/InstructionsView';
import { LoadFailed } from '@/components/inspection/PageStates';
import { LoadingBlock } from '@/components/ui/Spinner';
import { useInspectionData, useInstructionDetail } from '@/lib/inspection-data';
import { usePersona } from '@/lib/persona';
import { defaultDisciplineId } from '@/lib/portal';
import { useAddResponse, useTransitionInstruction } from '@/lib/queries';
import { useRecordActions } from '@/lib/record';
import { useSession } from '@/lib/session';
import { useSave } from '@/lib/use-save';
import { useProjectId, useProjectPath } from '@/lib/project-route';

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
  const projectId = useProjectId();
  const path = useProjectPath(projectId);
  const router = useRouter();
  const search = useSearchParams();
  const home = '/sim/instructions';
  const persona = usePersona(projectId);
  const { session } = useSession();
  const data = useInspectionData(projectId);
  const save = useSave();
  const record = useRecordActions(projectId, data.disciplines);
  const transition = useTransitionInstruction(projectId);
  const addResponse = useAddResponse(projectId);

  // A notification arrives as ?open=<instruction id>: that instruction is the one shown until the person picks another or closes it.
  const openId = search.get('open');
  const selectedId = openId && data.instructions.some((entry) => entry.id === openId) ? openId : null;
  const selected = useInstructionDetail(projectId, data.instructions.find((i) => i.id === selectedId), data.lookups);
  // Picking an instruction puts it in the address, so the browser's Back button returns to where the person came from.
  const closeSelected = () => {
    if (typeof window !== 'undefined' && window.history.length > 1) router.back();
    else router.replace(path(home));
  };

  // "Issue an instruction from this observation" arrives as ?observation=<id>. Use it once.
  const fromObservationId = search.get('observation');
  const [usedObservationId, setUsedObservationId] = useState<string | null>(null);
  const fromObservation = fromObservationId && fromObservationId !== usedObservationId ? data.observations.find((o) => o.id === fromObservationId) ?? null : null;
  const clearFromObservation = useCallback(() => {
    setUsedObservationId(fromObservationId);
    router.replace(path(home));
  }, [fromObservationId, path, router, home]);

  // "Write an instruction from this suggestion" arrives as ?suggestion=<id>. Use it once; only an accepted suggestion can be used.
  const fromSuggestionId = search.get('suggestion');
  const [usedSuggestionId, setUsedSuggestionId] = useState<string | null>(null);
  const fromSuggestion = fromSuggestionId && fromSuggestionId !== usedSuggestionId ? data.suggestions.find((s) => s.id === fromSuggestionId && s.status === 'accepted') ?? null : null;
  const clearFromSuggestion = useCallback(() => {
    setUsedSuggestionId(fromSuggestionId);
    router.replace(path(home));
  }, [fromSuggestionId, path, router, home]);

  if (data.isPending || !persona) return <LoadingBlock label="Loading instructions" />;
  if (data.isError || !data.project) return <LoadFailed what="instructions" onRetry={() => void data.refetch()} />;

  return (
    <InstructionsView
      mode={mode}
      startOnWaiting={search.get('waiting') === '1'}
      project={data.project}
      instructions={data.instructions}
      siteVisits={data.visits}
      observations={data.observations}
      disciplines={data.disciplines}
      defaultDisciplineId={defaultDisciplineId(session, projectId, data.disciplines)}
      activePersona={persona}
      selectedInstruction={selected ?? null}
      onSelectInstruction={(instruction) => router.push(path(`${home}?open=${instruction.id}`))}
      onClearSelectedInstruction={closeSelected}
      onSelectVisit={() => router.push(path(`/sim`))}
      onSelectObservation={() => router.push(path(`/sim/observations`))}
      initialObservationToInstruct={fromObservation}
      onClearInitialObservationToInstruct={clearFromObservation}
      initialSuggestionToInstruct={fromSuggestion}
      onClearInitialSuggestionToInstruct={clearFromSuggestion}
      onCreateInstruction={record.issueInstruction}
      onAmendInstruction={(id, edit) => record.editInstruction(data.instructions.find((entry) => entry.id === id)!, edit)}
      onTransitionInstruction={(instructionId, to, comment) =>
        save(async () => void (await transition.mutateAsync({ instructionId, to, comment: comment?.trim() || undefined })), 'Instruction updated.')
      }
      onAddResponse={(instructionId, kind, body) =>
        save(async () => void (await addResponse.mutateAsync({ instructionId, kind, body })), 'Reply sent.')
      }
    />
  );
}
