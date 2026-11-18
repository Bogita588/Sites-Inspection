'use client';

import Link from 'next/link';

import { Badge } from '@/components/ui/Badge';
import { EmptyState } from '@/components/ui/EmptyState';
import { ORG_ROLE_LABEL, REPORT_STATUS_LABEL, REPORT_STATUS_TONE, formatDate, formatPercent } from '@/lib/format';
import { useProjectPath } from '@/lib/project-route';
import type { ApiProgressReport } from '@/types/api';

/** The field reports, one card each, with the way to open them. */
export function ReportCards({ projectId, reports, nameOf, mayWrite }: { projectId: string; reports: ApiProgressReport[]; nameOf: (userId: string) => string; mayWrite: boolean }) {
  const path = useProjectPath(projectId);
  if (reports.length === 0) {
    return <EmptyState title="No reports yet">{mayWrite ? 'Write the first field report for this project, or answer a request above.' : 'Reports from site appear here once they are sent.'}</EmptyState>;
  }
  return (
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
          <Link href={path(`/reports/${report.id}`)} className="pcpc-btn pcpc-btn-secondary mt-3 min-h-11 text-xs">
            {report.status === 'draft' || report.status === 'returned' ? 'Open and edit' : 'Open report'}
          </Link>
        </li>
      ))}
    </ul>
  );
}
