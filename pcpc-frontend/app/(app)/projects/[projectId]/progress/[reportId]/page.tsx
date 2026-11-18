'use client';

import { useParams } from 'next/navigation';
import { useState } from 'react';

import { LoadFailed } from '@/components/inspection/PageStates';
import { RecommendDialog, ReturnDialog, SignOffDialog } from '@/components/progress/ProgressDialogs';
import { ReportDetailView } from '@/components/progress/ReportDetailView';
import { ReportFormDialog } from '@/components/progress/ReportFormDialog';
import { LoadingBlock } from '@/components/ui/Spinner';
import { useInspectionData } from '@/lib/inspection-data';
import { useAttachments, useProgressReport, useReportActions } from '@/lib/queries';
import { useSession } from '@/lib/session';
import { useReportSaver } from '@/lib/use-report-saver';
import { useSave } from '@/lib/use-save';
import { useProjectId } from '@/lib/project-route';

type Dialog = 'edit' | 'recommend' | 'sign_off' | 'return' | null;

export default function ReportPage() {
  const { reportId } = useParams<{ reportId: string }>();
  const projectId = useProjectId();
  const { session } = useSession();
  const data = useInspectionData(projectId);
  const report = useProgressReport(projectId, reportId);
  const files = useAttachments(projectId, 'progress_report', reportId);
  const actions = useReportActions(projectId);
  const saveReport = useReportSaver(projectId);
  const save = useSave();
  const [dialog, setDialog] = useState<Dialog>(null);

  if (report.isPending || data.isPending || !session) return <LoadingBlock label="Loading the report" />;
  if (report.isError || !data.lookups) return <LoadFailed what="this report" onRetry={() => void report.refetch()} />;
  const directory = data.lookups.directory;
  const current = report.data;

  return (
    <>
      <ReportDetailView
        projectId={projectId}
        report={current}
        nameOf={(userId) => directory.person(userId).fullName}
        currentUserId={session.user.userId}
        files={files.data}
        onEdit={() => setDialog('edit')}
        onSend={() => void save(async () => void (await actions.submit.mutateAsync({ id: current.id, expectedVersion: current.version })), 'Report sent to the project manager.').catch(() => undefined)}
        onRecommend={() => setDialog('recommend')}
        onSignOff={() => setDialog('sign_off')}
        onReturn={() => setDialog('return')}
      />

      {dialog === 'edit' && <ReportFormDialog report={current} onClose={() => setDialog(null)} onSave={async (form, options) => void (await saveReport(current, form, options))} />}
      {dialog === 'recommend' && (
        <RecommendDialog report={current} onClose={() => setDialog(null)} onConfirm={async (stance, comment) => save(async () => void (await actions.recommend.mutateAsync({ id: current.id, stance, ...(comment ? { comment } : {}) })), 'Recommendation added.')} />
      )}
      {dialog === 'sign_off' && (
        <SignOffDialog report={current} onClose={() => setDialog(null)} onConfirm={async (values) => save(async () => void (await actions.signOff.mutateAsync({ id: current.id, expectedVersion: current.version, ...values })), 'Report signed off.')} />
      )}
      {dialog === 'return' && (
        <ReturnDialog report={current} onClose={() => setDialog(null)} onConfirm={async (reason) => save(async () => void (await actions.returnReport.mutateAsync({ id: current.id, expectedVersion: current.version, reason })), 'Report returned to its author.')} />
      )}
    </>
  );
}
