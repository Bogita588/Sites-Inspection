'use client';

import { useParams, useRouter } from 'next/navigation';
import { useState } from 'react';

import { LoadFailed } from '@/components/inspection/PageStates';
import { ObservationsView } from '@/components/inspection/ObservationsView';
import { LoadingBlock } from '@/components/ui/Spinner';
import { useInspectionData, useObservationDetail } from '@/lib/inspection-data';
import { errorMessage } from '@/lib/errors';
import { sourceLabel } from '@/lib/format';
import { usePersona } from '@/lib/persona';
import { useCreateObservation, useUploadEvidence } from '@/lib/queries';
import { useSave } from '@/lib/use-save';

export default function ObservationsPage() {
  const { projectId } = useParams<{ projectId: string }>();
  const router = useRouter();
  const persona = usePersona(projectId);
  const data = useInspectionData(projectId);
  const save = useSave();
  const createObservation = useCreateObservation(projectId);
  const upload = useUploadEvidence(projectId);

  // The open observation is chosen here so its photos can be fetched for it alone.
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = useObservationDetail(projectId, data.observations.find((o) => o.id === selectedId));

  if (data.isPending || !persona) return <LoadingBlock label="Loading observations" />;
  if (data.isError || !data.project) return <LoadFailed what="observations" onRetry={() => void data.refetch()} />;

  return (
    <ObservationsView
      project={data.project}
      observations={data.observations}
      siteVisits={data.visits}
      disciplines={data.disciplines}
      activePersona={persona}
      selectedObs={selected ?? null}
      onSelectObs={(observation) => setSelectedId(observation.id)}
      onClearSelectedObs={() => setSelectedId(null)}
      onSelectVisit={() => router.push(`/projects/${projectId}/sim`)}
      onDraftInstruction={(observation) => router.push(`/projects/${projectId}/instructions?observation=${observation.id}`)}
      sourceOf={(key) => sourceLabel(key, key ? data.disciplines.find((discipline) => discipline.key === key)?.name : undefined)}
      onCreateObservation={({ description, disciplineId, locationText, visibility, siteVisitId, photo }) =>
        save(async () => {
          const created = await createObservation.mutateAsync({
            description,
            locationText,
            visibility,
            siteVisitId,
            disciplineKey: data.disciplines.find((d) => d.id === disciplineId)?.key,
          });
          if (photo) {
            try {
              await upload.mutateAsync({ entityType: 'observation', entityId: created.id, file: photo });
            } catch (error) {
              return { warning: `${created.reference} was saved, but its photo did not upload. ${errorMessage(error)}` };
            }
          }
        }, 'Observation recorded.')
      }
    />
  );
}
