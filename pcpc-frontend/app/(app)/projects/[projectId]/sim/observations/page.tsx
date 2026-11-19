'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { LoadFailed } from '@/components/inspection/PageStates';
import { ObservationsView } from '@/components/inspection/ObservationsView';
import { SibTabs } from '@/components/sim/SibTabs';
import { LoadingBlock } from '@/components/ui/Spinner';
import { useInspectionData, useObservationDetail } from '@/lib/inspection-data';
import { sourceLabel } from '@/lib/format';
import { useAwaitingYou } from '@/lib/queries';
import { usePersona } from '@/lib/persona';
import { defaultDisciplineId } from '@/lib/portal';
import { useRecordActions } from '@/lib/record';
import { useSession } from '@/lib/session';
import { useProjectId, useProjectPath } from '@/lib/project-route';

export default function ObservationsPage() {
  const projectId = useProjectId();
  const path = useProjectPath(projectId);
  const router = useRouter();
  const persona = usePersona(projectId);
  const { session } = useSession();
  const awaiting = useAwaitingYou(projectId);
  const data = useInspectionData(projectId);
  const record = useRecordActions(projectId, data.disciplines);

  // The open observation is chosen here so its photos can be fetched for it alone.
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = useObservationDetail(projectId, data.observations.find((o) => o.id === selectedId));

  if (data.isPending || !persona) return <LoadingBlock label="Loading observations" />;
  if (data.isError || !data.project) return <LoadFailed what="observations" onRetry={() => void data.refetch()} />;

  return (
    <>
      <SibTabs projectId={projectId} waiting={awaiting} current="observations" />
    <ObservationsView
      project={data.project}
      observations={data.observations}
      siteVisits={data.visits}
      disciplines={data.disciplines}
      defaultDisciplineId={defaultDisciplineId(session, projectId, data.disciplines)}
      activePersona={persona}
      selectedObs={selected ?? null}
      onSelectObs={(observation) => setSelectedId(observation.id)}
      onClearSelectedObs={() => setSelectedId(null)}
      onSelectVisit={() => router.push(path(`/sim`))}
      onDraftInstruction={(observation) => router.push(path(`/sim/instructions?observation=${observation.id}`))}
      sourceOf={(key) => sourceLabel(key, key ? data.disciplines.find((discipline) => discipline.key === key)?.name : undefined)}
      onCreateObservation={record.logObservation}
      onEditObservation={record.editObservation}
    />
    </>
  );
}
