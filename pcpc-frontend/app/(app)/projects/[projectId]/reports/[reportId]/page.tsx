'use client';

import { useParams } from 'next/navigation';
import { useState } from 'react';

import { LoadFailed } from '@/components/inspection/PageStates';
import { RecommendDialog, ReturnDialog, SignOffDialog } from '@/components/progress/ProgressDialogs';
import { ReportDetailView } from '@/components/progress/ReportDetailView';
import { ReportFormDialog } from '@/components/progress/ReportFormDialog';
import { WeeklyReportForm } from '@/components/weekly/WeeklyReportForm';
import { LoadingBlock } from '@/components/ui/Spinner';
import { useInspectionData } from '@/lib/inspection-data';
import { useAttachments, useProgressReport, useReportActions, useReportTemplate, useSaveSection } from '@/lib/queries';
import { useSession } from '@/lib/session';
import { useReportSaver } from '@/lib/use-report-saver';
import { useSave } from '@/lib/use-save';
import { useProjectId } from '@/lib/project-route';
import { todayIso } from '@/lib/weekly-report';
import type { SectionData, SectionKey } from '@/types/api';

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
  const template = useReportTemplate(projectId);
  const saveSection = useSaveSection(projectId);
  const [dialog, setDialog] = useState<Dialog>(null);
  // A structured report opens in its form while the author can still edit it; "Done for now" shows it as the project manager will see it.
  const [editing, setEditing] = useState<boolean | null>(null);

  if (report.isPending || data.isPending || !session) return <LoadingBlock label="Loading the report" />;
  if (report.isError || !data.lookups) return <LoadFailed what="this report" onRetry={() => void report.refetch()} />;
  const directory = data.lookups.directory;
  const current = report.data;
  const structured = current.templateVersion != null;
  if (structured && !template.data) return template.isError ? <LoadFailed what="the report form" onRetry={() => void template.refetch()} /> : <LoadingBlock label="Loading the report" />;
  const showForm = structured && (editing ?? current.actions.includes('edit')) && current.actions.includes('edit');
  const saveOne = async (key: SectionKey, data: SectionData) => save(async () => void (await saveSection.mutateAsync({ reportId: current.id, key, expectedVersion: current.version, data })), 'Section saved.');
  const send = () => void save(async () => void (await actions.submit.mutateAsync({ id: current.id, expectedVersion: current.version })), 'Report sent to the project manager.').then(() => setEditing(false)).catch(() => undefined);

  if (showForm && template.data) {
    return <WeeklyReportForm projectId={projectId} report={current} template={template.data} onSaveSection={saveOne} onSend={send} onLeave={() => setEditing(false)} today={todayIso()} />;
  }

  return (
    <>
      <ReportDetailView
        projectId={projectId}
        report={current}
        nameOf={(userId) => directory.person(userId).fullName}
        currentUserId={session.user.userId}
        files={files.data}
        template={template.data}
        onEdit={() => (structured ? setEditing(true) : setDialog('edit'))}
        onSend={send}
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
