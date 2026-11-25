'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { LoadFailed } from '@/components/inspection/PageStates';
import { CloseInspectionDialog } from '@/components/sim/CloseInspectionDialog';
import { OpenInspectionDialog } from '@/components/sim/OpenInspectionDialog';
import { SibTabs } from '@/components/sim/SibTabs';
import { SimIndexView } from '@/components/sim/SimIndexView';
import { Modal } from '@/components/ui/Modal';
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
  const [cancelling, setCancelling] = useState<ApiSimIndexEntry | null>(null);
  const [closing, setClosing] = useState<ApiSimIndexEntry | null>(null);
  // The drafts of the inspection being closed: each must be issued or discarded, so they are listed in the dialog.
  const closingPage = useSimPage(projectId, closing?.id);

  // Starting on site opens the page at once and goes straight to it.
  const onStart = (page: ApiSimIndexEntry) => void save(async () => void (await visits.start.mutateAsync(page.id)), 'Inspection started.').then(() => router.push(path(`/sim/${page.id}`)), () => {});

  if (pages.isPending) return <LoadingBlock label="Loading the Site Instruction Book" />;
  if (pages.isError) return <LoadFailed what="the Site Instruction Book" onRetry={() => void pages.refetch()} />;

  return (
    <>
      <SibTabs projectId={projectId} waiting={awaiting} current="inspections" />
      <SimIndexView projectId={projectId} waiting={awaiting} pages={pages.data} mayOpen={canDo(session, 'sim_page:open', projectId)} onOpen={() => setOpening(true)} onClosePage={setClosing} onStart={onStart} onCancelPage={setCancelling} closedByName={(userId) => members.data?.find((member) => member.userId === userId)?.fullName} />

      {opening && (
        <OpenInspectionDialog
          onClose={() => setOpening(false)}
          onConfirm={async (values) => {
            let id = '';
            await save(async () => void (id = (await visits.open.mutateAsync(values)).id), values.startNow === false ? 'Inspection scheduled.' : 'Inspection opened.');
            // Straight to its page, which is open and ready to write on.
            if (id && values.startNow !== false) router.push(path(`/sim/${id}`));
          }}
        />
      )}

      {cancelling && (
        <Modal title="Cancel this inspection?" onClose={() => setCancelling(null)}>
          <p className="text-sm">{`${cancelling.reference} (${cancelling.purpose}) will not take place. It stays in the list as Cancelled, and nothing can be written on it.`}</p>
          <div className="mt-4 flex justify-end gap-2 border-t border-border pt-4">
            <button type="button" className="pcpc-btn pcpc-btn-secondary min-h-11" onClick={() => setCancelling(null)}>Keep it</button>
            <button type="button" className="pcpc-btn pcpc-btn-primary min-h-11" onClick={() => void save(async () => void (await visits.cancel.mutateAsync(cancelling.id)), 'Inspection cancelled.').then(() => setCancelling(null), () => {})}>Cancel inspection</button>
          </div>
        </Modal>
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
