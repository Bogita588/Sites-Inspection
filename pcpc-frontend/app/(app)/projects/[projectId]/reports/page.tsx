'use client';

import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';

import { LoadFailed } from '@/components/inspection/PageStates';
import { ReportFormDialog } from '@/components/progress/ReportFormDialog';
import { RequestReportDialog, SkipRequestDialog } from '@/components/reports/RequestDialogs';
import { ReportsView } from '@/components/reports/ReportsView';
import { Modal } from '@/components/ui/Modal';
import { LoadingBlock } from '@/components/ui/Spinner';
import { useInspectionData } from '@/lib/inspection-data';
import { canDo, membershipsFor } from '@/lib/portal';
import { useProjectId, useProjectPath } from '@/lib/project-route';
import { nextRequestSuggestion } from '@/lib/report-requests';
import { REPORT_KIND_LABEL, formatDate } from '@/lib/format';
import { useMembers, useProgressReports, useReportActions, useReportRequests, useRequestActions } from '@/lib/queries';
import { thisWeek } from '@/lib/weekly-report';
import { useSession } from '@/lib/session';
import { ReportSectionsPanel } from '@/components/weekly/ReportSectionsPanel';
import { useReportSaver } from '@/lib/use-report-saver';
import { useSave } from '@/lib/use-save';
import type { ApiReportRequest } from '@/types/api';

type Dialog = { kind: 'write'; request?: ApiReportRequest } | { kind: 'ask'; from?: ApiReportRequest } | { kind: 'skip'; request: ApiReportRequest } | { kind: 'cancel'; request: ApiReportRequest } | null;

export default function ReportsPage() {
  const projectId = useProjectId();
  const path = useProjectPath(projectId);
  const router = useRouter();
  const { session } = useSession();
  const data = useInspectionData(projectId);
  const mayWrite = canDo(session, 'progress:submit', projectId);
  const mayRequest = canDo(session, 'progress:request', projectId);
  const reports = useProgressReports(projectId);
  const requests = useReportRequests(projectId, { enabled: mayWrite || mayRequest });
  const members = useMembers(projectId);
  const actions = useRequestActions(projectId);
  const saveReport = useReportSaver(projectId);
  const reportActions = useReportActions(projectId);
  // The clerk of works writes the weekly report in sections; the contractor still uses the form below.
  const isClerk = membershipsFor(session, projectId).some((m) => m.role === 'clerk_of_works');
  const save = useSave();
  const [dialog, setDialog] = useState<Dialog>(null);
  const hasClerkOfWorks = useMemo(() => (members.data ?? []).some((member) => member.role === 'clerk_of_works' && member.status === 'active'), [members.data]);

  if (reports.isPending || data.isPending || !session) return <LoadingBlock label="Loading reports" />;
  if (reports.isError || !data.lookups) return <LoadFailed what="reports" onRetry={() => void reports.refetch()} />;
  const directory = data.lookups.directory;
  const close = () => setDialog(null);

  return (
    <>
      {mayRequest && <ReportSectionsPanel projectId={projectId} />}
      <ReportsView
        projectId={projectId}
        reports={reports.data}
        requests={mayWrite || mayRequest ? (requests.data ?? []) : undefined}
        nameOf={(userId) => directory.person(userId).fullName}
        mayWrite={mayWrite}
        mayRequest={mayRequest}
        onNewReport={(requestId) => {
          if (!isClerk) return setDialog({ kind: 'write', ...(requestId ? { request: requests.data?.find((request) => request.id === requestId) } : {}) } as Dialog);
          const request = requestId ? requests.data?.find((r) => r.id === requestId) : undefined;
          const period = request ? { periodStart: request.periodStart, periodEnd: request.periodEnd } : thisWeek();
          void save(async () => void (await reportActions.create.mutateAsync({ structured: true, ...period, ...(request ? { requestId: request.id } : {}), narrative: '', workItems: [] }).then((created) => router.push(path(`/reports/${created.id}`)))), 'Weekly report started.').catch(() => undefined);
        }}
        onAsk={(from) => setDialog({ kind: 'ask', ...(from ? { from } : {}) })}
        onSkip={(request) => setDialog({ kind: 'skip', request })}
        onCancel={(request) => setDialog({ kind: 'cancel', request })}
      />

      {dialog?.kind === 'write' && (
        <ReportFormDialog
          {...(dialog.request ? { request: dialog.request } : {})}
          onClose={close}
          onSave={async (form, options) => {
            const id = await saveReport(null, form, options);
            // A draft goes straight to its page, where it can be reviewed and sent; a sent report stays in the list.
            if (!options.send && id) router.push(path(`/reports/${id}`));
          }}
        />
      )}

      {dialog?.kind === 'ask' && (
        <RequestReportDialog
          hasClerkOfWorks={hasClerkOfWorks}
          initial={dialog.from ? { requestedFromRole: dialog.from.requestedFromRole, ...(nextRequestSuggestion(dialog.from) ?? { kind: 'special' as const }) } : undefined}
          onClose={close}
          onConfirm={async (values) => save(async () => void (await actions.create.mutateAsync(values)), 'Report requested.')}
        />
      )}

      {dialog?.kind === 'skip' && (
        <SkipRequestDialog
          title={`No ${REPORT_KIND_LABEL[dialog.request.kind].toLowerCase()} for ${formatDate(dialog.request.periodStart)} to ${formatDate(dialog.request.periodEnd)}`}
          onClose={close}
          onConfirm={async (reason) => save(async () => void (await actions.skip.mutateAsync({ id: dialog.request.id, expectedVersion: dialog.request.version, reason })), 'Noted: no report this period.')}
        />
      )}

      {dialog?.kind === 'cancel' && (
        <Modal title="Cancel this request?" onClose={close}>
          <p className="text-sm">They will no longer be asked for this report.</p>
          <div className="mt-5 flex justify-end gap-2 border-t border-border pt-4">
            <button type="button" onClick={close} className="pcpc-btn pcpc-btn-secondary min-h-11">Keep it</button>
            <button
              type="button"
              className="pcpc-btn pcpc-btn-danger min-h-11"
              onClick={() => {
                const request = dialog.request;
                void save(async () => void (await actions.cancel.mutateAsync({ id: request.id, expectedVersion: request.version })), 'Request cancelled.').then(close).catch(() => undefined);
              }}
            >
              Cancel request
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}
