import Link from 'next/link';

import { Badge } from '@/components/ui/Badge';
import { Icon } from '@/components/ui/Icon';
import { PHASE_LABEL, formatDate } from '@/lib/format';
import { waitingPath } from '@/lib/overview';
import { PHASE_DOT } from '@/lib/phase-colours';
import type { ApiProjectOverview, ApiWaitingItem, ProjectPhase } from '@/types/api';

const KIND_LABEL: Record<ApiWaitingItem['kind'], string> = { instruction: 'Instruction', report: 'Report', request: 'Report request', extension: 'Extension of time', suggestion: 'Suggestion' };
/** What the clerk does with each kind of thing, in the words they would use. */
const VERB: Record<ApiWaitingItem['kind'], string> = { instruction: 'Check on site', request: 'Write the report', report: 'Open the report', extension: 'Open', suggestion: 'Open' };

/**
 * The clerk of works' front door: a thin project bar, the inspection to continue, and what is waiting for them, each with one clear button.
 * The clerk is on site with a phone, so what they must do comes first and the project's background is left to the screens below.
 */
export function ClerkToday({ projectId, data, project, onNewInspection }: { projectId: string; data: ApiProjectOverview; project: { reference: string; name: string; phase: ProjectPhase }; onNewInspection?: () => void }) {
  const base = `/projects/${projectId}`;
  const items = data.waiting?.items ?? [];
  const total = data.waiting?.total ?? 0;

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <span className="rounded bg-secondary px-2 py-0.5 font-mono text-xs font-medium">{project.reference}</span>
        <span className="inline-flex items-center gap-2 rounded-full bg-secondary py-1 pr-3 pl-2.5 text-xs font-bold">
          <span aria-hidden="true" className={`size-2 rounded-full ${PHASE_DOT[project.phase]}`} />
          {PHASE_LABEL[project.phase]}
        </span>
        <h1 className="w-full">{project.name}</h1>
      </header>

      <section aria-label="Inspection" className="space-y-2">
        <h2>My work today</h2>
        {data.banner ? (
          <Link href={`${base}/sim/${data.banner.id}`} className="pcpc-card flex items-center gap-3 border-primary bg-primary p-4 text-primary-foreground hover:brightness-110">
            <Icon name="clipboard" className="size-6 shrink-0" />
            <span className="min-w-0 flex-1">
              <span className="block text-lg font-bold">Continue inspection <span className="whitespace-nowrap">{data.banner.reference}</span></span>
              <span className="block truncate text-sm opacity-90">
                {data.banner.purpose}
                {data.banner.scheduledAt ? ` · ${formatDate(data.banner.scheduledAt)}` : ''}
                {data.banner.more > 0 ? ` · +${data.banner.more} more open` : ''}
              </span>
            </span>
            <span aria-hidden="true" className="text-xl">&rarr;</span>
          </Link>
        ) : (
          <div className="pcpc-card flex flex-wrap items-center justify-between gap-3 p-4">
            <p className="text-base font-semibold">No inspection is open.</p>
            {onNewInspection && (
              <button type="button" className="pcpc-btn pcpc-btn-primary" onClick={onNewInspection}>
                Start an inspection
              </button>
            )}
          </div>
        )}
      </section>

      <section aria-label="To do on site" className="space-y-2">
        <div className="flex items-center justify-between gap-3">
          <h2>To do on site</h2>
          {total > 0 && <Badge tone="warning">{`${total} waiting`}</Badge>}
        </div>
        {items.length === 0 ? (
          <p role="status" className="rounded-lg bg-success-soft px-4 py-3 text-base font-semibold text-success">Nothing is waiting on you. All clear.</p>
        ) : (
          <ul className="space-y-3">
            {items.map((item) => (
              <li key={`${item.kind}-${item.id}`} className="pcpc-card flex items-center gap-3 border-l-4 border-l-warning p-3 md:p-4">
                <span className="min-w-0 flex-1">
                  <span className="block text-base font-bold">{item.title}</span>
                  <span className="block text-sm text-muted-foreground">
                    {KIND_LABEL[item.kind]}
                    {item.reference ? ` · ${item.reference}` : ''}
                    {item.dueDate ? ` · due ${formatDate(item.dueDate)}` : ''}
                  </span>
                  {item.overdue && <Badge tone="danger">Overdue</Badge>}
                </span>
                <Link href={`${base}${waitingPath(data.view, item)}`} className="pcpc-btn pcpc-btn-primary shrink-0" aria-label={`${VERB[item.kind]}: ${item.title}`}>
                  {VERB[item.kind]}
                </Link>
              </li>
            ))}
          </ul>
        )}
        {total > items.length && <p className="text-sm text-muted-foreground">{`And ${total - items.length} more.`}</p>}
      </section>
    </div>
  );
}
