'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { LoadFailed } from '@/components/inspection/PageStates';
import { ExtensionDecisionDialog, ExtensionRequestDialog } from '@/components/progress/ProgressDialogs';
import { ProgressView } from '@/components/progress/ProgressView';
import { ReportFormDialog } from '@/components/progress/ReportFormDialog';
import { Modal } from '@/components/ui/Modal';
import { LoadingBlock } from '@/components/ui/Spinner';
import { errorMessage } from '@/lib/errors';
import { useInspectionData } from '@/lib/inspection-data';
import { canDo } from '@/lib/portal';
import { useExtensionActions, useExtensions, useProgressReports, useProgressSummary, useUploadEvidence } from '@/lib/queries';
import { useSession } from '@/lib/session';
import { useReportSaver } from '@/lib/use-report-saver';
import { useSave } from '@/lib/use-save';
import type { ApiExtension } from '@/types/api';
import { useProjectId, useProjectPath } from '@/lib/project-route';

export default function ProgressPage() {
  const projectId = useProjectId();
  const path = useProjectPath(projectId);
  const router = useRouter();
  const { session } = useSession();
  const data = useInspectionData(projectId);
  const summary = useProgressSummary(projectId);
  const reports = useProgressReports(projectId);
  const mayViewTime = canDo(session, 'extension:view', projectId);
  const extensions = useExtensions(projectId, { enabled: mayViewTime });
  const extensionActions = useExtensionActions(projectId);
  const upload = useUploadEvidence(projectId);
  const saveReport = useReportSaver(projectId);
  const save = useSave();
  const [writing, setWriting] = useState(false);
  const [requesting, setRequesting] = useState(false);
  const [deciding, setDeciding] = useState<ApiExtension | null>(null);
  const [withdrawing, setWithdrawing] = useState<ApiExtension | null>(null);

  if (reports.isPending || data.isPending || !session) return <LoadingBlock label="Loading progress" />;
  if (reports.isError || !data.lookups) return <LoadFailed what="progress" onRetry={() => void reports.refetch()} />;
  const directory = data.lookups.directory;

  return (
    <>
      <ProgressView
        projectId={projectId}
        summary={summary.data}
        reports={reports.data}
        extensions={mayViewTime ? (extensions.data ?? []) : undefined}
        nameOf={(userId) => directory.person(userId).fullName}
        currentUserId={session.user.userId}
        mayWrite={canDo(session, 'progress:submit', projectId)}
        mayRequest={canDo(session, 'extension:request', projectId)}
        mayDecide={canDo(session, 'extension:decide', projectId)}
        onNewReport={() => setWriting(true)}
        onRequestExtension={() => setRequesting(true)}
        onDecide={setDeciding}
        onWithdraw={setWithdrawing}
      />

      {writing && (
        <ReportFormDialog
          onClose={() => setWriting(false)}
          onSave={async (form, options) => {
            const id = await saveReport(null, form, options);
            // A draft goes straight to its page, where it can be reviewed and sent; a sent report stays in the list.
            if (!options.send && id) router.push(path(`/progress/${id}`));
          }}
        />
      )}

      {requesting && (
        <ExtensionRequestDialog
          onClose={() => setRequesting(false)}
          onConfirm={async ({ days, reason, files }) =>
            save(async () => {
              const made = await extensionActions.request.mutateAsync({ requestedDays: days, reason });
              const failed: string[] = [];
              for (const file of files) {
                try {
                  await upload.mutateAsync({ entityType: 'extension_request', entityId: made.id, file });
                } catch (error) {
                  failed.push(`${file.name} (${errorMessage(error)})`);
                }
              }
              if (failed.length > 0) return { warning: `The request was sent, but ${failed.length === 1 ? 'a file' : `${failed.length} files`} did not upload: ${failed.join('; ')}.` };
            }, 'Request sent to the project manager.')
          }
        />
      )}

      {deciding && (
        <ExtensionDecisionDialog
          extension={deciding}
          onClose={() => setDeciding(null)}
          onConfirm={async (values) => save(async () => void (await extensionActions.decide.mutateAsync({ id: deciding.id, expectedVersion: deciding.version, ...values })), values.decision === 'grant' ? 'Time granted.' : 'Request declined.')}
        />
      )}

      {withdrawing && (
        <Modal title={`Withdraw ${withdrawing.reference}?`} onClose={() => setWithdrawing(null)}>
          <p className="text-sm">The project manager will no longer be asked to decide on it.</p>
          <div className="mt-5 flex justify-end gap-2 border-t border-border pt-4">
            <button type="button" onClick={() => setWithdrawing(null)} className="pcpc-btn pcpc-btn-secondary min-h-11">Keep it</button>
            <button
              type="button"
              className="pcpc-btn pcpc-btn-danger min-h-11"
              onClick={() => {
                const request = withdrawing;
                void save(async () => void (await extensionActions.withdraw.mutateAsync({ id: request.id, expectedVersion: request.version })), 'Request withdrawn.').then(() => setWithdrawing(null)).catch(() => undefined);
              }}
            >
              Withdraw
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}
