'use client';

import Link from 'next/link';

import { EntryFiles } from '@/components/sim/SimEntries';
import { ReportPdfButton } from '@/components/weekly/ReportPdfButton';
import { WeeklyReportView } from '@/components/weekly/WeeklyReportView';
import { Badge } from '@/components/ui/Badge';
import { Icon } from '@/components/ui/Icon';
import { ORG_ROLE_LABEL, REPORT_STATUS_LABEL, REPORT_STATUS_TONE, STANCE_LABEL, STANCE_TONE, VISIBILITY_SHORT, VISIBILITY_TONE, formatDate, formatDateTime, formatPercent } from '@/lib/format';
import { barWidth, sendProblem, statusNote } from '@/lib/progress';
import type { ApiAttachment, ApiProgressReportDetail, ApiReportTemplate, ReportAction } from '@/types/api';
import { useProjectPath } from '@/lib/project-route';

interface Props {
  projectId: string;
  report: ApiProgressReportDetail;
  nameOf: (userId: string) => string;
  currentUserId: string;
  files: ApiAttachment[] | undefined;
  /** Needed to draw a structured weekly report. */
  template?: ApiReportTemplate | undefined;
  onEdit: () => void;
  onSend: () => void;
  onRecommend: () => void;
  onSignOff: () => void;
  onReturn: () => void;
}

function Figure({ label, value, note, tone }: { label: string; value: number | null; note?: string | undefined; tone: string }) {
  return (
    <div className="rounded-lg border border-border bg-surface p-3">
      <div className="pcpc-eyebrow">{label}</div>
      <div className="mt-1 text-2xl font-bold tabular-nums">{formatPercent(value)}</div>
      <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} {...(value === null ? {} : { 'aria-valuenow': value })} className="mt-2 h-2 overflow-hidden rounded-full bg-secondary">
        <div className={`h-full rounded-full ${tone}`} style={{ width: barWidth(value) }} />
      </div>
      {note && <p className="mt-1 text-xs text-muted-foreground">{note}</p>}
    </div>
  );
}

/** One report, in full: what the author reported, what the project manager verified, the advice given, and what this person may do next. */
export function ReportDetailView({ projectId, report, nameOf, currentUserId, files, template, onEdit, onSend, onRecommend, onSignOff, onReturn }: Props) {
  const path = useProjectPath(projectId);
  const has = (action: ReportAction) => report.actions.includes(action);
  const isAuthor = report.createdBy === currentUserId;
  const cannotSend = sendProblem(report);
  const differs = report.verifiedPercent !== null && report.reportedPercent !== null && Math.abs(report.verifiedPercent - report.reportedPercent) >= 0.005;

  return (
    <div className="space-y-5">
      <Link href={path(`/reports`)} className="inline-flex min-h-11 items-center gap-1 text-xs font-bold text-muted-foreground hover:text-foreground">
        <Icon name="back" className="size-4" />
        All reports
      </Link>

      <header className="pcpc-card bg-card p-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className="pcpc-eyebrow">{report.reference}</span>
          <Badge tone={REPORT_STATUS_TONE[report.status]}>{REPORT_STATUS_LABEL[report.status]}</Badge>
          <Badge tone={VISIBILITY_TONE[report.visibility]}>{VISIBILITY_SHORT[report.visibility]}</Badge>
        </div>
        <h1 className="mt-1 text-lg font-bold">{`${formatDate(report.periodStart)} to ${formatDate(report.periodEnd)}`}</h1>
        <p className="mt-1 text-xs text-muted-foreground">{`By ${nameOf(report.createdBy)} (${ORG_ROLE_LABEL[report.authorOrganisationRole]})${report.submittedAt ? `, sent ${formatDateTime(report.submittedAt)}` : ''}`}</p>
        <p role="status" className="mt-3 rounded-md border border-border bg-surface p-3 text-xs">{statusNote(report, isAuthor)}</p>
        {report.templateVersion != null && <div className="mt-3"><ReportPdfButton projectId={projectId} reportId={report.id} name={report.documentNumber ?? report.reference} /></div>}
      </header>

      <div className="grid gap-3 sm:grid-cols-2">
        <Figure label="Reported" value={report.reportedPercent} tone="bg-warning" note="The author's own figure." />
        <Figure label="Verified by the project manager" value={report.verifiedPercent} tone="bg-success" note={report.status === 'signed_off' ? (differs ? 'Different from the reported figure.' : 'Same as the reported figure.') : 'Set when the report is signed off.'} />
      </div>
      {differs && report.verificationReason && (
        <p className="rounded-md border border-border bg-surface p-3 text-xs"><strong>Why the verified figure differs: </strong>{report.verificationReason}</p>
      )}

      {report.templateVersion != null && template ? (
        <WeeklyReportView report={report} template={template} showStatus={isAuthor && report.status !== 'signed_off'} />
      ) : (
        <>
        <section aria-label="What was done" className="space-y-2">
          <h2 className="text-sm font-bold">What was done</h2>
          <p className="whitespace-pre-line text-sm">{report.narrative || 'Nothing written yet.'}</p>
        </section>

        {report.workItems.length > 0 && (
          <section aria-label="Work items" className="space-y-2">
            <h2 className="text-sm font-bold">Work items</h2>
            <ul className="space-y-2">
              {report.workItems.map((item, index) => (
                <li key={`${item.name}-${index}`} className="rounded-lg border border-border bg-card p-3">
                  <div className="flex items-baseline justify-between gap-3 text-sm"><span className="font-bold">{item.name}</span><span className="tabular-nums">{formatPercent(item.percent)}</span></div>
                  <div className="mt-1 h-2 overflow-hidden rounded-full bg-secondary"><div className="h-full rounded-full bg-info" style={{ width: barWidth(item.percent) }} /></div>
                </li>
              ))}
            </ul>
          </section>
        )}

        {report.delaysConstraints && (
          <section aria-label="Delays and constraints" className="space-y-2">
            <h2 className="text-sm font-bold">Delays and constraints</h2>
            <p className="whitespace-pre-line text-sm">{report.delaysConstraints}</p>
          </section>
        )}

        </>
      )}

      <section aria-label="Files" className="space-y-2">
        <h2 className="text-sm font-bold">{`Files (${files?.length ?? 0})`}</h2>
        {files && files.length > 0 ? <EntryFiles projectId={projectId} files={files} /> : <p className="rounded-lg border border-dashed border-border px-3 py-4 text-xs text-muted-foreground">No files on this report.</p>}
      </section>

      {(report.recommendations.length > 0 || has('recommend')) && (
        <section aria-label="Recommendations" className="space-y-2">
          <h2 className="text-sm font-bold">{`Recommendations (${report.recommendations.length})`}</h2>
          <p className="text-xs text-muted-foreground">Advice from consultants, seen by PLENG only. The project manager decides.</p>
          {report.recommendations.length === 0 ? (
            <p className="rounded-lg border border-dashed border-border px-3 py-4 text-xs text-muted-foreground">No recommendations yet.</p>
          ) : (
            <ul className="space-y-2">
              {report.recommendations.map((entry) => (
                <li key={entry.id} className="rounded-lg border border-border bg-card p-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone={STANCE_TONE[entry.stance]}>{STANCE_LABEL[entry.stance]}</Badge>
                    <span className="text-xs font-bold">{nameOf(entry.userId)}</span>
                    <span className="text-xs text-muted-foreground">{formatDateTime(entry.createdAt)}</span>
                  </div>
                  {entry.comment && <p className="mt-1 whitespace-pre-line text-sm">{entry.comment}</p>}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {report.actions.length > 0 && (
        <div className="sticky bottom-0 -mx-1 flex flex-col gap-2 border-t border-border bg-card px-1 pt-3 sm:flex-row sm:flex-wrap">
          {has('edit') && <button type="button" className="pcpc-btn pcpc-btn-secondary min-h-11" onClick={onEdit}>{report.templateVersion != null ? 'Continue the report' : 'Edit report'}</button>}
          {has('submit') && (
            <button type="button" className="pcpc-btn pcpc-btn-primary min-h-11 disabled:opacity-60" disabled={cannotSend !== null} title={cannotSend ?? undefined} onClick={onSend}>
              {report.status === 'returned' ? 'Send again' : 'Send to the PM'}
            </button>
          )}
          {has('recommend') && <button type="button" className="pcpc-btn pcpc-btn-secondary min-h-11" onClick={onRecommend}>Add recommendation</button>}
          {has('return') && <button type="button" className="pcpc-btn pcpc-btn-secondary min-h-11" onClick={onReturn}>Return to author</button>}
          {has('sign_off') && <button type="button" className="pcpc-btn pcpc-btn-primary min-h-11" onClick={onSignOff}>Sign off</button>}
        </div>
      )}
      {has('submit') && cannotSend && <p className="text-xs text-muted-foreground">{cannotSend}</p>}
    </div>
  );
}
