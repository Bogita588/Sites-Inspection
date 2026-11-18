'use client';

import Link from 'next/link';

import { ReportCards } from '@/components/reports/ReportCards';
import { Badge } from '@/components/ui/Badge';
import { Icon } from '@/components/ui/Icon';
import { REPORT_KIND_LABEL, REPORT_STATUS_LABEL, REQUEST_ROLE_LABEL, REQUEST_STATUS_LABEL, REQUEST_STATUS_TONE, formatDate } from '@/lib/format';
import { useProjectPath } from '@/lib/project-route';
import { canAskNext, sortRequests } from '@/lib/report-requests';
import type { ApiProgressReport, ApiReportRequest } from '@/types/api';

interface Props {
  projectId: string;
  reports: ApiProgressReport[];
  /** Undefined when this person is never asked for reports and does not ask for them (consultants, the client). */
  requests: ApiReportRequest[] | undefined;
  nameOf: (userId: string) => string;
  /** The contractor and the clerk of works write reports. */
  mayWrite: boolean;
  /** The project manager asks for them. */
  mayRequest: boolean;
  /** `requestId` is set when the report answers a request. */
  onNewReport: (requestId?: string) => void;
  onAsk: (suggestionFrom?: ApiReportRequest) => void;
  onSkip: (request: ApiReportRequest) => void;
  onCancel: (request: ApiReportRequest) => void;
}

/** Reports: what has been asked for, what has been written, and where each stands. */
export function ReportsView({ projectId, reports, requests, nameOf, mayWrite, mayRequest, onNewReport, onAsk, onSkip, onCancel }: Props) {
  const path = useProjectPath(projectId);
  const sorted = sortRequests(requests ?? []);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold">Reports</h1>
          <p className="text-xs text-muted-foreground">Field reports: what was asked for, what was sent, and where each one stands.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {mayWrite && <button type="button" className="pcpc-btn pcpc-btn-primary min-h-11 text-xs" onClick={() => onNewReport()}><Icon name="plus" className="size-4" />New report</button>}
          {mayRequest && <button type="button" className="pcpc-btn pcpc-btn-primary min-h-11 text-xs" onClick={() => onAsk()}><Icon name="plus" className="size-4" />Request a report</button>}
        </div>
      </div>

      {sorted.length > 0 && (
        <section aria-labelledby="requests-heading" className="space-y-2">
          <h2 id="requests-heading" className="text-sm font-bold">Requested</h2>
          <ul aria-label="Report requests" className="grid gap-3 md:grid-cols-2">
            {sorted.map((request) => {
              const draft = request.report && (request.report.status === 'draft' || request.report.status === 'returned') ? request.report : null;
              return (
                <li key={request.id} className="pcpc-card bg-card p-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="pcpc-eyebrow">{REQUEST_ROLE_LABEL[request.requestedFromRole]}</span>
                    <Badge tone={REQUEST_STATUS_TONE[request.status]}>{REQUEST_STATUS_LABEL[request.status]}</Badge>
                    {request.overdue && <Badge tone="danger">Overdue</Badge>}
                  </div>
                  <h3 className="mt-1 text-sm font-bold">{REPORT_KIND_LABEL[request.kind]}</h3>
                  <p className="mt-0.5 text-xs">{`${formatDate(request.periodStart)} to ${formatDate(request.periodEnd)}`}</p>
                  <p className="mt-0.5 text-2xs text-muted-foreground">{`Due ${formatDate(request.dueDate)} · asked by ${nameOf(request.createdBy)}`}</p>
                  {request.note && <p className="mt-1 whitespace-pre-line text-xs text-muted-foreground">{request.note}</p>}
                  {request.skipReason && <p className="mt-1 text-xs"><strong>No report: </strong>{request.skipReason}</p>}
                  {request.report && <p className="mt-1 text-2xs text-muted-foreground">{`${request.report.reference} · ${REPORT_STATUS_LABEL[request.report.status]}`}</p>}

                  <div className="mt-3 flex flex-wrap gap-2">
                    {mayWrite && request.status === 'open' && !request.report && (
                      <>
                        <button type="button" className="pcpc-btn pcpc-btn-primary min-h-11 text-xs" onClick={() => onNewReport(request.id)}>Write this report</button>
                        <button type="button" className="pcpc-btn pcpc-btn-secondary min-h-11 text-xs" onClick={() => onSkip(request)}>No report this period</button>
                      </>
                    )}
                    {mayWrite && request.status === 'open' && draft && (
                      <Link href={path(`/reports/${draft.id}`)} className="pcpc-btn pcpc-btn-primary min-h-11 text-xs">Continue the report</Link>
                    )}
                    {mayRequest && request.status === 'open' && (
                      <button type="button" className="pcpc-btn pcpc-btn-secondary min-h-11 text-xs" onClick={() => onCancel(request)}>Cancel request</button>
                    )}
                    {mayRequest && canAskNext(request) && (
                      <button type="button" className="pcpc-btn pcpc-btn-secondary min-h-11 text-xs" onClick={() => onAsk(request)}>Ask for the next one</button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <section aria-labelledby="reports-heading" className="space-y-2">
        <h2 id="reports-heading" className="text-sm font-bold">{`Reports (${reports.length})`}</h2>
        <ReportCards projectId={projectId} reports={reports} nameOf={nameOf} mayWrite={mayWrite} />
      </section>
    </div>
  );
}
