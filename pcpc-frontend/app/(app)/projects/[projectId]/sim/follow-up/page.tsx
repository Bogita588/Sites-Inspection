'use client';

import { useSearchParams } from 'next/navigation';
import { Suspense, useMemo } from 'react';

import { LoadFailed } from '@/components/inspection/PageStates';
import { FollowUpView } from '@/components/sim/FollowUpView';
import { LoadingBlock } from '@/components/ui/Spinner';
import { useInspectionData } from '@/lib/inspection-data';
import { buildFollowUp } from '@/lib/follow-up';
import { waitingForYou } from '@/lib/instruction-waiting';
import { canDo } from '@/lib/portal';
import { useProjectId } from '@/lib/project-route';
import { useSession } from '@/lib/session';

/** Site Instruction Book > Follow-up: off site, follow up what the inspections produced, for one inspection or the whole book. */
export default function FollowUpPage() {
  return (
    <Suspense fallback={<LoadingBlock label="Loading Follow-up" />}>
      <FollowUpBody />
    </Suspense>
  );
}

function FollowUpBody() {
  const projectId = useProjectId();
  const search = useSearchParams();
  const { session } = useSession();
  const data = useInspectionData(projectId);
  const rights = useMemo(
    () => ({
      issue: canDo(session, 'instruction:issue', projectId),
      respond: canDo(session, 'instruction:respond', projectId),
      verifySite: canDo(session, 'instruction:verify_site', projectId),
      verify: canDo(session, 'instruction:verify', projectId),
    }),
    [session, projectId],
  );
  const canDecide = canDo(session, 'suggestion:decide', projectId);
  const closeOwn = canDo(session, 'instruction:close_own', projectId);
  const myId = session?.user.userId ?? '';
  const rows = useMemo(
    () => buildFollowUp({ instructions: data.instructions, observations: data.observations, suggestions: data.suggestions, waitingFor: (instruction) => waitingForYou(instruction.status, { ...rights, verify: rights.verify || (closeOwn && (instruction.createdBy.userId === myId || instruction.issuedBy?.userId === myId)) }), canDecide, me: myId }),
    [data.instructions, data.observations, data.suggestions, rights, canDecide, closeOwn, myId],
  );

  if (data.isPending) return <LoadingBlock label="Loading Follow-up" />;
  if (data.isError) return <LoadFailed what="Follow-up" onRetry={() => void data.refetch()} />;

  return <FollowUpView projectId={projectId} rows={rows} visits={data.visits.map((visit) => ({ id: visit.id, reference: visit.reference, purpose: visit.purpose }))} initialScope={search.get('visit') ?? 'all'} initialOpen={search.get('open')} />;
}
