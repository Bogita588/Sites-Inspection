'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { LoadFailed } from '@/components/inspection/PageStates';
import { CloseInspectionDialog } from '@/components/sim/CloseInspectionDialog';
import { OpenInspectionDialog } from '@/components/sim/OpenInspectionDialog';
import { SibTabs } from '@/components/sim/SibTabs';
import { SimIndexView } from '@/components/sim/SimIndexView';
import { LoadingBlock } from '@/components/ui/Spinner';
import { canDo } from '@/lib/portal';
import { useAwaitingYou, useMembers, useSimPage, useSimPages, useVisitActions } from '@/lib/queries';
import { useSession } from '@/lib/session';
import { useSave } from '@/lib/use-save';
import type { ApiSimIndexEntry } from '@/types/api';
import { useProjectId, useProjectPath } from '@/lib/project-route';

export default function SimIndexPage() {
  const projectId = useProjectId();
  const path = useProjectPath(projectId);
  const router = useRouter();
  const { session } = useSession();
  const awaiting = useAwaitingYou(projectId);
  const pages = useSimPages(projectId);
  const members = useMembers(projectId);
  const visits = useVisitActions(projectId);
  const save = useSave();
  const [opening, setOpening] = useState(false);
  const [closing, setClosing] = useState<ApiSimIndexEntry | null>(null);
  // The drafts of the inspection being closed: each must be issued or discarded, so they are listed in the dialog.
  const closingPage = useSimPage(projectId, closing?.id);

  if (pages.isPending) return <LoadingBlock label="Loading the Site Instruction Book" />;
  if (pages.isError) return <LoadFailed what="the Site Instruction Book" onRetry={() => void pages.refetch()} />;

  return (
    <>
      <SibTabs projectId={projectId} waiting={awaiting} current="inspections" />
      <SimIndexView projectId={projectId} waiting={awaiting} pages={pages.data} mayOpen={canDo(session, 'sim_page:open', projectId)} onOpen={() => setOpening(true)} onClosePage={setClosing} />

      {opening && (
        <OpenInspectionDialog
          onClose={() => setOpening(false)}
          onConfirm={async (values) => {
            let id = '';
            await save(async () => void (id = (await visits.open.mutateAsync(values)).id), 'Inspection opened.');
            // Straight to its page, which is open and ready to write on.
            if (id) router.push(path(`/sim/${id}`));
          }}
        />
      )}

      {closing && closingPage.data && (
        <CloseInspectionDialog
          reference={closing.reference}
          members={members.data ?? []}
          drafts={closingPage.data.entries.instructions.filter((entry) => entry.status === 'draft').map((entry) => ({ id: entry.id, reference: entry.reference, title: entry.title }))}
          onClose={() => setClosing(null)}
          onConfirm={async (values) => save(async () => void (await visits.close.mutateAsync({ visitId: closing.id, ...values })), 'Inspection closed.')}
        />
      )}
    </>
  );
}
