'use client';

import { useState } from 'react';

import { LoadFailed } from '@/components/inspection/PageStates';
import { ExtensionDecisionDialog, ExtensionRequestDialog } from '@/components/progress/ProgressDialogs';
import { ProgressView } from '@/components/progress/ProgressView';
import { Modal } from '@/components/ui/Modal';
import { LoadingBlock } from '@/components/ui/Spinner';
import { errorMessage } from '@/lib/errors';
import { useInspectionData } from '@/lib/inspection-data';
import { canDo } from '@/lib/portal';
import { useExtensionActions, useExtensions, useProgressSummary, useUploadEvidence } from '@/lib/queries';
import { useSession } from '@/lib/session';
import { useSave } from '@/lib/use-save';
import type { ApiExtension } from '@/types/api';
import { useProjectId } from '@/lib/project-route';

export default function ProgressPage() {
  const projectId = useProjectId();
  const { session } = useSession();
  const data = useInspectionData(projectId);
  const summary = useProgressSummary(projectId);
  const mayViewTime = canDo(session, 'extension:view', projectId);
  const extensions = useExtensions(projectId, { enabled: mayViewTime });
  const extensionActions = useExtensionActions(projectId);
  const upload = useUploadEvidence(projectId);
  const save = useSave();
  const [requesting, setRequesting] = useState(false);
  const [deciding, setDeciding] = useState<ApiExtension | null>(null);
  const [withdrawing, setWithdrawing] = useState<ApiExtension | null>(null);

  if (summary.isPending || data.isPending || !session) return <LoadingBlock label="Loading progress" />;
  if (summary.isError || !data.lookups) return <LoadFailed what="progress" onRetry={() => void summary.refetch()} />;
  const directory = data.lookups.directory;

  return (
    <>
      <ProgressView
        projectId={projectId}
        summary={summary.data}
        extensions={mayViewTime ? (extensions.data ?? []) : undefined}
        nameOf={(userId) => directory.person(userId).fullName}
        currentUserId={session.user.userId}
        mayRequest={canDo(session, 'extension:request', projectId)}
        mayDecide={canDo(session, 'extension:decide', projectId)}
        onRequestExtension={() => setRequesting(true)}
        onDecide={setDeciding}
        onWithdraw={setWithdrawing}
      />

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
