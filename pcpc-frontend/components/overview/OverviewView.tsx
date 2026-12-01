import Link from 'next/link';

import { Badge } from '@/components/ui/Badge';
import { EmptyState } from '@/components/ui/EmptyState';
import { Icon } from '@/components/ui/Icon';
import { INSTRUCTION_STATUS_LABEL, INSTRUCTION_STATUS_TONE, REPORT_STATUS_LABEL, REPORT_STATUS_TONE, formatDate, formatDateTime } from '@/lib/format';
import { ACCENT, type Accent } from '@/lib/accent';
import { GROUP_LABEL, activityPath, activitySummary, instructionPath, kpisFor, stackWidths, waitingPath } from '@/lib/overview';
import type { ApiProjectOverview } from '@/types/api';

const GROUP_TONE: Record<keyof typeof GROUP_LABEL, string> = {
  issued: 'bg-primary',
  inProgress: 'bg-warning',
  awaitingVerification: 'bg-info',
  completed: 'bg-success',
  paused: 'bg-muted-foreground/50',
};

const KPI_STRIPE = { warning: 'border-l-warning bg-warning-soft', danger: 'border-l-danger bg-danger-soft' } as const;

const KIND_LABEL = { instruction: 'Instruction', report: 'Report', request: 'Report request', extension: 'Extension of time', suggestion: 'Suggestion' } as const;

/**
 * A project's Overview, from one answer. The server leaves out whatever the person may not see, so each part below is simply shown
 * when it is there. It only reads: every line leads to the screen where the work is done.
 */
export function OverviewView({ projectId, data, glance = false }: { projectId: string; data: ApiProjectOverview; glance?: boolean }) {
  const base = `/projects/${projectId}`;
  // "At a glance" is for a person whose own work is shown above it (the clerk of works): the open inspection, the tiles and what is
  // waiting are left out here, so nothing is said twice.
  const kpis = glance ? [] : kpisFor(data);
  const firstColumn = !glance && data.waiting ? 'waiting' : data.latest ? 'latest' : null;

  return (
    <div className="space-y-4">
      {!glance && data.banner && (
        <Link href={`${base}/sim/${data.banner.id}`} className="pcpc-card flex items-center gap-3 border-primary bg-secondary p-3 hover:bg-accent md:p-4">
          <Icon name="clipboard" className="size-5 shrink-0 text-primary" />
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-bold">{`Open inspection: ${data.banner.reference}`}</span>
            <span className="block truncate text-xs text-muted-foreground">
              {data.banner.purpose}
              {data.banner.scheduledAt ? ` · ${formatDate(data.banner.scheduledAt)}` : ''}
              {data.banner.more > 0 ? ` · +${data.banner.more} more open` : ''}
            </span>
          </span>
          <span aria-hidden="true">&rarr;</span>
        </Link>
      )}

      {kpis.length > 0 && (
        <ul aria-label="Key figures" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {kpis.map((kpi) => (
            <li key={kpi.key}>
              <Link href={`${base}${kpi.path ?? ''}`} className={`pcpc-card block h-full border-l-4 p-3 hover:brightness-95 md:p-4 ${kpi.tone ? KPI_STRIPE[kpi.tone] : 'border-l-primary'}`} data-tone={kpi.tone}>
                <span className="block text-xs font-bold text-muted-foreground">{kpi.label}</span>
                <span className={`mt-1 block text-2xl font-bold tabular-nums ${kpi.tone === 'danger' ? 'text-danger' : ''}`}>{kpi.value}</span>
                <span className="mt-0.5 block text-xs text-muted-foreground">{kpi.note}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,13fr)_minmax(0,7fr)]">
        <div className="min-w-0 space-y-4">
          {firstColumn === 'waiting' && data.waiting && <ActionRequired projectId={projectId} data={data} />}
          {firstColumn === 'latest' && data.latest && <Latest base={base} data={data} />}
          {data.reports && <ReportsCard base={base} data={data} />}
        </div>
        <div className="min-w-0 space-y-4">
          {data.instructions && <Breakdown base={base} data={data} />}
          <Activity base={base} data={data} />
        </div>
      </div>
    </div>
  );
}

function Card({ title, label, children, action, accent = 'neutral' }: { title: string; label?: string; children: React.ReactNode; action?: React.ReactNode; accent?: Accent }) {
  return (
    <section aria-label={label ?? title} className={`pcpc-card overflow-hidden border-t-4 bg-card ${ACCENT[accent].top}`}>
      <div className={`flex items-center justify-between gap-3 border-b border-border p-3 md:p-4 ${ACCENT[accent].head}`}>
        <h2 className="text-base font-bold">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

function ActionRequired({ projectId, data }: { projectId: string; data: ApiProjectOverview }) {
  const waiting = data.waiting!;
  const base = `/projects/${projectId}`;
  return (
    <Card title="Action required" label="Waiting on you" accent="warning" action={waiting.total > 0 ? <Badge tone="warning">{`${waiting.total} waiting`}</Badge> : undefined}>
      {waiting.items.length === 0 ? (
        <div className="p-4">
          <EmptyState title="Nothing is waiting on you">When something needs you, it shows up here.</EmptyState>
        </div>
      ) : (
        <ul className="divide-y divide-border">
          {waiting.items.map((item) => (
            <li key={`${item.kind}-${item.id}`}>
              <Link href={`${base}${waitingPath(data.view, item)}`} className="flex items-center gap-3 px-3 py-3 hover:bg-accent md:px-4">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-bold">{item.title}</span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {KIND_LABEL[item.kind]}
                    {item.reference ? ` · ${item.reference}` : ''}
                    {item.dueDate ? ` · due ${formatDate(item.dueDate)}` : ''}
                  </span>
                </span>
                {item.overdue && <Badge tone="danger">Overdue</Badge>}
              </Link>
            </li>
          ))}
        </ul>
      )}
      {waiting.total > waiting.items.length && <p className="border-t border-border px-3 py-2 text-xs text-muted-foreground md:px-4">{`And ${waiting.total - waiting.items.length} more.`}</p>}
    </Card>
  );
}

function Latest({ base, data }: { base: string; data: ApiProjectOverview }) {
  const rows = data.latest ?? [];
  return (
    <Card title="Latest instructions" label="Latest" accent="info">
      {rows.length === 0 ? (
        <div className="p-4">
          <EmptyState title="No instructions yet">Instructions appear here once they are issued.</EmptyState>
        </div>
      ) : (
        <ul className="divide-y divide-border">
          {rows.map((row) => (
            <li key={row.id}>
              <Link href={`${base}${instructionPath(data.view, row.id)}`} className="flex items-center gap-3 px-3 py-3 hover:bg-accent md:px-4">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-bold">{row.title}</span>
                  <span className="block truncate text-xs text-muted-foreground">{row.reference}</span>
                </span>
                <Badge tone={INSTRUCTION_STATUS_TONE[row.status]}>{INSTRUCTION_STATUS_LABEL[row.status]}</Badge>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function ReportsCard({ base, data }: { base: string; data: ApiProjectOverview }) {
  const reports = data.reports!;
  const client = data.view === 'client';
  const figures: [string, number][] = client
    ? [['Signed off', reports.signedOff]]
    : [['Requested', reports.openRequests], ['Late', reports.overdueRequests], ...(data.view === 'project_manager' || data.view === 'lead' ? ([['To sign off', reports.awaitingSignOff]] as [string, number][]) : [])];
  return (
    <Card title="Reports" accent="success" action={<Link href={`${base}/reports`} className="text-xs font-bold underline">Open reports</Link>}>
      <div className="space-y-3 p-3 md:p-4">
        <dl className="grid grid-cols-3 gap-3">
          {figures.map(([label, value]) => (
            <div key={label}>
              <dt className="text-xs font-bold text-muted-foreground">{label}</dt>
              <dd className={`text-xl font-bold tabular-nums ${label === 'Late' && value > 0 ? 'text-danger' : ''}`}>{value}</dd>
            </div>
          ))}
        </dl>
        {reports.latest ? (
          <p className="text-sm">
            <Link href={`${base}/reports/${reports.latest.id}`} className="font-bold underline">{reports.latest.reference}</Link>
            {` · ${formatDate(reports.latest.periodStart)} to ${formatDate(reports.latest.periodEnd)} `}
            <Badge tone={REPORT_STATUS_TONE[reports.latest.status]}>{REPORT_STATUS_LABEL[reports.latest.status]}</Badge>
          </p>
        ) : (
          <p className="text-sm text-muted-foreground">No report yet.</p>
        )}
      </div>
    </Card>
  );
}

function Breakdown({ base, data }: { base: string; data: ApiProjectOverview }) {
  const instructions = data.instructions!;
  const widths = stackWidths(instructions.groups);
  const keys = Object.keys(GROUP_LABEL) as (keyof typeof GROUP_LABEL)[];
  return (
    <Card title="Instructions" accent="primary" action={<Link href={`${base}${instructionPath(data.view)}`} className="text-xs font-bold underline">Open</Link>}>
      <div className="space-y-3 p-3 md:p-4">
        {instructions.total === 0 ? (
          <p className="text-sm text-muted-foreground">No instructions issued yet.</p>
        ) : (
          <div role="img" aria-label={keys.map((key) => `${GROUP_LABEL[key]}: ${instructions.groups[key]}`).join(', ')} className="flex h-3 overflow-hidden rounded-full bg-secondary">
            {keys.map((key) => (widths[key] ? <div key={key} className={GROUP_TONE[key]} style={{ width: `${widths[key]}%` }} /> : null))}
          </div>
        )}
        <ul className="space-y-1.5">
          {keys.map((key) => (
            <li key={key} className="flex items-center justify-between gap-3 text-sm">
              <span className="flex items-center gap-2">
                <span aria-hidden="true" className={`size-2.5 rounded-full ${GROUP_TONE[key]}`} />
                {GROUP_LABEL[key]}
              </span>
              <span className="font-bold tabular-nums">{instructions.groups[key]}</span>
            </li>
          ))}
        </ul>
        {instructions.overdue > 0 && <p className="text-sm font-bold text-danger">{`${instructions.overdue} overdue`}</p>}
      </div>
    </Card>
  );
}

function Activity({ base, data }: { base: string; data: ApiProjectOverview }) {
  return (
    <Card title="Recent activity" label="Recent activity">
      {data.activity.length === 0 ? (
        <div className="p-4">
          <EmptyState title="Nothing yet">What happens on the project shows up here.</EmptyState>
        </div>
      ) : (
        <ul className="divide-y divide-border">
          {data.activity.map((entry) => (
            <li key={entry.id}>
              <Link href={`${base}${activityPath(data.view, entry)}`} className="block px-3 py-2.5 hover:bg-accent md:px-4">
                <span className="block text-sm font-semibold">{activitySummary(entry)}</span>
                <span className="block text-xs text-muted-foreground">{[entry.actorName, formatDateTime(entry.occurredAt)].filter(Boolean).join(' · ')}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
