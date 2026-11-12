'use client';

import { useParams, useRouter } from 'next/navigation';

import { LoadFailed } from '@/components/inspection/PageStates';
import { SiteVisitsView } from '@/components/inspection/SiteVisitsView';
import { LoadingBlock } from '@/components/ui/Spinner';
import { useInspectionData } from '@/lib/inspection-data';
import { usePersona } from '@/lib/persona';
import { useCancelVisit, useCompleteVisit, useDecideVisit, useRequestVisit } from '@/lib/queries';
import { useSave } from '@/lib/use-save';

export default function SiteVisitsPage() {
  const { projectId } = useParams<{ projectId: string }>();
  const router = useRouter();
  const persona = usePersona(projectId);
  const data = useInspectionData(projectId);
  const save = useSave();

  const requestVisit = useRequestVisit(projectId);
  const decideVisit = useDecideVisit(projectId);
  const completeVisit = useCompleteVisit(projectId);
  const cancelVisit = useCancelVisit(projectId);

  if (data.isPending || !persona) return <LoadingBlock label="Loading site visits" />;
  if (data.isError || !data.project) return <LoadFailed what="site visits" onRetry={() => void data.refetch()} />;

  return (
    <SiteVisitsView
      project={data.project}
      siteVisits={data.visits}
      observations={data.observations}
      members={data.members}
      disciplines={data.disciplines}
      activePersona={persona}
      onRequestVisit={(input) => save(async () => void (await requestVisit.mutateAsync(input)), 'Visit requested.')}
      onDecideVisit={(visitId, decision, reason, scheduledAt, attendeeUserIds) =>
        save(
          async () => void (await decideVisit.mutateAsync({ visitId, decision, reason, scheduledAt, attendeeUserIds })),
          decision === 'approve' ? 'Visit approved.' : 'Visit rejected.',
        )
      }
      onCompleteVisit={(visitId, attendedUserIds) =>
        save(async () => void (await completeVisit.mutateAsync({ visitId, attendedUserIds })), 'Visit completed. Attendance recorded.')
      }
      onCancelVisit={(visitId, reason) => save(async () => void (await cancelVisit.mutateAsync({ visitId, reason })), 'Visit request cancelled.')}
      onOpenObservationModal={() => router.push(`/projects/${projectId}/observations`)}
      onOpenSim={(visit) => router.push(`/projects/${projectId}/sim/${visit.id}`)}
      onSelectObservation={() => router.push(`/projects/${projectId}/observations`)}
    />
  );
}
