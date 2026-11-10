'use client';

import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useMemo, useState } from 'react';

import { DefectsView } from '@/components/inspection/DefectsView';
import { LoadFailed } from '@/components/inspection/PageStates';
import { LoadingBlock } from '@/components/ui/Spinner';
import { errorMessage } from '@/lib/errors';
import { useDefectDetail, useInspectionData } from '@/lib/inspection-data';
import { usePersona } from '@/lib/persona';
import { useCreateDefect, useLinkDefectInstruction, useTransitionDefect, useUploadEvidence } from '@/lib/queries';
import { useSave } from '@/lib/use-save';
import type { DefectStatus } from '@/types/api';

const TRANSITION_MESSAGE: Record<DefectStatus, string> = {
  open: 'Defect updated.',
  assigned: 'Defect assigned to the contractor.',
  in_progress: 'Defect updated.',
  submitted_for_verification: 'Sent for verification.',
  closed: 'Defect verified and closed.',
  reopened: 'Defect reopened.',
};

export default function DefectsPage() {
  // useSearchParams needs a Suspense boundary above it.
  return (
    <Suspense fallback={<LoadingBlock label="Loading defects" />}>
      <DefectsScreen />
    </Suspense>
  );
}

function DefectsScreen() {
  const { projectId } = useParams<{ projectId: string }>();
  const router = useRouter();
  const search = useSearchParams();
  const persona = usePersona(projectId);
  const data = useInspectionData(projectId);
  const save = useSave();
  const createDefect = useCreateDefect(projectId);
  const transition = useTransitionDefect(projectId);
  const linkInstruction = useLinkDefectInstruction(projectId);
  const upload = useUploadEvidence(projectId);

  // The open defect is chosen here so its history, photos and links are fetched for it alone.
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const openDefect = useDefectDetail(projectId, data.defects.find((d) => d.id === selectedId), data.lookups);
  // The view reads the open defect back out of this list, so the detailed copy goes in the list.
  const defects = useMemo(() => data.defects.map((d) => (openDefect && d.id === openDefect.id ? openDefect : d)), [data.defects, openDefect]);

  // "Raise a defect from this observation" arrives as ?observation=<id>. Use it once.
  const fromObservationId = search.get('observation');
  const [usedObservationId, setUsedObservationId] = useState<string | null>(null);
  const fromObservation = fromObservationId && fromObservationId !== usedObservationId ? data.observations.find((o) => o.id === fromObservationId) ?? null : null;
  const clearFromObservation = useCallback(() => {
    setUsedObservationId(fromObservationId);
    router.replace(`/projects/${projectId}/defects`);
  }, [fromObservationId, projectId, router]);

  if (data.isPending || !persona) return <LoadingBlock label="Loading defects" />;
  if (data.isError || !data.project) return <LoadFailed what="defects" onRetry={() => void data.refetch()} />;

  return (
    <DefectsView
      project={data.project}
      defects={defects}
      siteVisits={data.visits}
      observations={data.observations}
      instructions={data.instructions}
      members={data.members}
      disciplines={data.disciplines}
      activePersona={persona}
      selectedDefect={openDefect ?? null}
      onSelectDefect={(defect) => setSelectedId(defect.id)}
      onClearSelectedDefect={() => setSelectedId(null)}
      onSelectVisit={() => router.push(`/projects/${projectId}/site-visits`)}
      onSelectObservation={() => router.push(`/projects/${projectId}/observations`)}
      onSelectInstruction={() => router.push(`/projects/${projectId}/instructions`)}
      initialObservationToDefect={fromObservation}
      onClearInitialObservationToDefect={clearFromObservation}
      onCreateDefect={({ title, description, locationText, severity, dueDate, disciplineId, siteVisitId, observationId, assignedProjectOrganisationId, assignedToUserId, visibility, photo }) =>
        save(async () => {
          const created = await createDefect.mutateAsync({
            title,
            description,
            locationText,
            severity: severity ?? 'medium',
            dueDate,
            siteVisitId,
            observationId,
            visibility,
            disciplineKey: data.disciplines.find((d) => d.id === disciplineId)?.key,
          });
          // Assigning and the photo are separate steps. If one fails, the defect still exists: say what is missing.
          const missing: string[] = [];
          if (assignedProjectOrganisationId) {
            try {
              await transition.mutateAsync({ defectId: created.id, to: 'assigned', assignedProjectOrganisationId, assignedToUserId, comment: 'Assigned to contractor for rectification.' });
            } catch (error) {
              missing.push(`it could not be assigned (${errorMessage(error)})`);
            }
          }
          if (photo) {
            try {
              await upload.mutateAsync({ entityType: 'defect', entityId: created.id, file: photo });
            } catch (error) {
              missing.push(`its photo did not upload (${errorMessage(error)})`);
            }
          }
          if (missing.length > 0) return { warning: `${created.reference} was saved, but ${missing.join(' and ')}.` };
        }, 'Defect recorded.')
      }
      onTransitionDefect={(defectId, to, options) =>
        save(async () => void (await transition.mutateAsync({ defectId, to, ...options })), TRANSITION_MESSAGE[to])
      }
      onLinkInstruction={(defectId, instructionId) =>
        save(async () => void (await linkInstruction.mutateAsync({ defectId, instructionId })), 'Instruction linked.')
      }
      onAddEvidence={(defectId, { file }) =>
        save(async () => void (await upload.mutateAsync({ entityType: 'defect', entityId: defectId, file })), 'Photo added.')
      }
    />
  );
}
