'use client';

import Link from 'next/link';
import { useState } from 'react';

import { ProgressSummaryCard } from '@/components/progress/ProgressSummaryCard';
import { EntryFiles } from '@/components/sim/SimEntries';
import { Badge } from '@/components/ui/Badge';
import { EmptyState } from '@/components/ui/EmptyState';
import { Icon } from '@/components/ui/Icon';
import { EXTENSION_STATUS_LABEL, EXTENSION_STATUS_TONE, ORG_ROLE_LABEL, REPORT_STATUS_LABEL, REPORT_STATUS_TONE, formatDate, formatDays, formatPercent } from '@/lib/format';
import { useAttachments } from '@/lib/queries';
import type { ApiExtension, ApiProgressReport, ApiProgressSummary } from '@/types/api';
import { useProjectPath } from '@/lib/project-route';

interface Props {
  projectId: string;
  summary: ApiProgressSummary | undefined;
  reports: ApiProgressReport[];
  /** Undefined when this person may not see requests for time (the client): the tab is then not shown. */
  extensions: ApiExtension[] | undefined;
  nameOf: (userId: string) => string;
  currentUserId: string;
  mayWrite: boolean;
  mayRequest: boolean;
  mayDecide: boolean;
  onNewReport: () => void;
  onRequestExtension: () => void;
  onDecide: (extension: ApiExtension) => void;
  onWithdraw: (extension: ApiExtension) => void;
}

function ExtensionFiles({ projectId, extensionId }: { projectId: string; extensionId: string }) {
  const files = useAttachments(projectId, 'extension_request', extensionId);
  return <EntryFiles projectId={projectId} files={files.data} />;
}

/** The project's progress: the figures, the field reports, and (for those who may see them) requests for more time. */
export function ProgressView({ projectId, summary, reports, extensions, nameOf, currentUserId, mayWrite, mayRequest, mayDecide, onNewReport, onRequestExtension, onDecide, onWithdraw }: Props) {
  const path = useProjectPath(projectId);
  const [tab, setTab] = useState<'reports' | 'time'>('reports');
  const showTime = extensions !== undefined;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold">Progress</h1>
          <p className="text-xs text-muted-foreground">Field reports, how far along the work is, and time.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {mayWrite && <button type="button" className="pcpc-btn pcpc-btn-primary min-h-11 text-xs" onClick={onNewReport}><Icon name="plus" className="size-4" />New report</button>}
          {mayRequest && <button type="button" className="pcpc-btn pcpc-btn-secondary min-h-11 text-xs" onClick={onRequestExtension}>Request extension of time</button>}
        </div>
      </div>

      {summary && <ProgressSummaryCard summary={summary} />}

      {showTime && (
        <div role="tablist" aria-label="Progress" className="flex gap-2">
          {(['reports', 'time'] as const).map((key) => (
            <button key={key} type="button" role="tab" aria-selected={tab === key} onClick={() => setTab(key)} className={`pcpc-btn min-h-11 text-xs ${tab === key ? 'pcpc-btn-primary' : 'pcpc-btn-secondary'}`}>
              {key === 'reports' ? `Reports (${reports.length})` : `Time (${extensions?.length ?? 0})`}
            </button>
          ))}
        </div>
      )}

      {tab === 'reports' || !showTime ? (
        reports.length === 0 ? (
          <EmptyState title="No reports yet">{mayWrite ? 'Write the first field report for this project.' : 'Reports from site appear here once they are sent.'}</EmptyState>
        ) : (
          <ul aria-label="Field reports" className="grid gap-3 md:grid-cols-2">
            {reports.map((report) => (
              <li key={report.id} className="pcpc-card bg-card p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="pcpc-eyebrow">{report.reference}</span>
                  <Badge tone={REPORT_STATUS_TONE[report.status]}>{REPORT_STATUS_LABEL[report.status]}</Badge>
                </div>
                <h2 className="mt-1 text-sm font-bold">{`${formatDate(report.periodStart)} to ${formatDate(report.periodEnd)}`}</h2>
                <p className="mt-0.5 text-2xs text-muted-foreground">{`By ${nameOf(report.createdBy)} (${ORG_ROLE_LABEL[report.authorOrganisationRole]})`}</p>
                <p className="mt-2 text-xs">
                  {`Reported ${formatPercent(report.reportedPercent)}`}
                  {report.status === 'signed_off' && <>{' · '}<strong>{`Verified ${formatPercent(report.verifiedPercent)}`}</strong></>}
                </p>
                <Link href={path(`/progress/${report.id}`)} className="pcpc-btn pcpc-btn-secondary mt-3 min-h-11 text-xs">
                  {report.status === 'draft' || report.status === 'returned' ? 'Open and edit' : 'Open report'}
                </Link>
              </li>
            ))}
          </ul>
        )
      ) : (extensions ?? []).length === 0 ? (
        <EmptyState title="No requests for time">{mayRequest ? 'If the work was held up, ask for an extension of time.' : 'Requests from the contractor appear here.'}</EmptyState>
      ) : (
        <ul aria-label="Requests for time" className="grid gap-3 md:grid-cols-2">
          {(extensions ?? []).map((extension) => (
            <li key={extension.id} className="pcpc-card bg-card p-4">
              <div className="flex flex-wrap items-center gap-2">
                <span className="pcpc-eyebrow">{extension.reference}</span>
                <Badge tone={EXTENSION_STATUS_TONE[extension.status]}>{EXTENSION_STATUS_LABEL[extension.status]}</Badge>
              </div>
              <h2 className="mt-1 text-sm font-bold">
                {`Asked for ${formatDays(extension.requestedDays)}`}
                {extension.status === 'granted' && extension.grantedDays !== null && <>{' · '}<span className="text-success">{`Granted ${formatDays(extension.grantedDays)}`}</span></>}
              </h2>
              <p className="mt-1 whitespace-pre-line text-xs text-muted-foreground">{extension.reason}</p>
              {extension.decisionReason && <p className="mt-1 text-xs"><strong>Decision: </strong>{extension.decisionReason}</p>}
              <p className="mt-1 text-2xs text-muted-foreground">{`Requested by ${nameOf(extension.requestedBy)}, ${formatDate(extension.createdAt)}`}</p>
              <ExtensionFiles projectId={projectId} extensionId={extension.id} />
              {extension.status === 'requested' && (mayDecide || (mayRequest && extension.requestedBy === currentUserId)) && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {mayDecide && <button type="button" className="pcpc-btn pcpc-btn-primary min-h-11 text-xs" onClick={() => onDecide(extension)}>Decide</button>}
                  {mayRequest && extension.requestedBy === currentUserId && <button type="button" className="pcpc-btn pcpc-btn-secondary min-h-11 text-xs" onClick={() => onWithdraw(extension)}>Withdraw</button>}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
