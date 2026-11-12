'use client';

import { useParams, useRouter } from 'next/navigation';
import { useState } from 'react';

import { LoadFailed } from '@/components/inspection/PageStates';
import { CloseInspectionDialog } from '@/components/sim/CloseInspectionDialog';
import { OpenInspectionDialog } from '@/components/sim/OpenInspectionDialog';
import { SimIndexView } from '@/components/sim/SimIndexView';
import { LoadingBlock } from '@/components/ui/Spinner';
import { canDo } from '@/lib/portal';
import { useMembers, useSimPages, useVisitActions } from '@/lib/queries';
import { useSession } from '@/lib/session';
import { useSave } from '@/lib/use-save';
import type { ApiSimIndexEntry } from '@/types/api';

export default function SimIndexPage() {
  const { projectId } = useParams<{ projectId: string }>();
  const router = useRouter();
  const { session } = useSession();
  const pages = useSimPages(projectId);
  const members = useMembers(projectId);
  const visits = useVisitActions(projectId);
  const save = useSave();
  const [opening, setOpening] = useState(false);
  const [closing, setClosing] = useState<ApiSimIndexEntry | null>(null);

  if (pages.isPending) return <LoadingBlock label="Loading the Site Instruction Manual" />;
  if (pages.isError) return <LoadFailed what="the Site Instruction Manual" onRetry={() => void pages.refetch()} />;

  return (
    <>
      <SimIndexView projectId={projectId} pages={pages.data} mayOpen={canDo(session, 'sim_page:open', projectId)} onOpen={() => setOpening(true)} onClosePage={setClosing} />

      {opening && (
        <OpenInspectionDialog
          onClose={() => setOpening(false)}
          onConfirm={async (values) => {
            let id = '';
            await save(async () => void (id = (await visits.open.mutateAsync(values)).id), 'Inspection opened.');
            // Straight to its page, which is open and ready to write on.
            if (id) router.push(`/projects/${projectId}/sim/${id}`);
          }}
        />
      )}

      {closing && (
        <CloseInspectionDialog
          reference={closing.reference}
          members={members.data ?? []}
          onClose={() => setClosing(null)}
          onConfirm={async (attendedUserIds) => save(async () => void (await visits.close.mutateAsync({ visitId: closing.id, attendedUserIds })), 'Inspection closed.')}
        />
      )}
    </>
  );
}
