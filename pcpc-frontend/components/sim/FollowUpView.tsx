'use client';

import Link from 'next/link';
import { useState } from 'react';

import { InstructionReplies } from '@/components/inspection/InstructionReplies';
import { Badge } from '@/components/ui/Badge';
import { EmptyState } from '@/components/ui/EmptyState';
import { FOLLOW_UP_GROUPS, FOLLOW_UP_KIND_LABEL, filterFollowUp, followUpHref, type FollowUpKind, type FollowUpRow } from '@/lib/follow-up';
import { useProjectPath } from '@/lib/project-route';

type KindFilter = FollowUpKind | 'all';

const KIND_ORDER: FollowUpKind[] = ['instruction', 'observation', 'suggestion'];
const KIND_ONE: Record<FollowUpKind, string> = { instruction: 'Instruction', observation: 'Observation', suggestion: 'Suggestion' };

interface Props {
  projectId: string;
  rows: FollowUpRow[];
  /** The inspections of the project, for the scope choice. */
  visits: { id: string; reference: string; purpose: string }[];
  /** The inspection to start on (from the address), or "all" for the whole book. */
  initialScope?: string;
  /** May this person write replies as the contractor? Everyone else only answers the ones directed to them. */
  canReply?: boolean;
}

/**
 * Off site, the team follows up what the inspections produced. One list for the whole Site Instruction Book or for one inspection, in three
 * groups: what waits on you, what waits on others, and what is done. Each row says what to do next and opens the entry in full.
 */
export function FollowUpView({ projectId, rows, visits, initialScope = 'all', canReply = false }: Props) {
  const path = useProjectPath(projectId);
  const [scope, setScope] = useState(visits.some((visit) => visit.id === initialScope) ? initialScope : 'all');
  const [kind, setKind] = useState<KindFilter>('all');
  // The row opened in place, to see the replies and answer them without leaving the list.
  const [openKey, setOpenKey] = useState<string | null>(null);

  const inScope = filterFollowUp(rows, scope, 'all');
  const shown = filterFollowUp(rows, scope, kind);
  const count = (key: KindFilter) => (key === 'all' ? inScope.length : inScope.filter((row) => row.kind === key).length);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold">Follow-up</h1>
          <p className="text-xs text-muted-foreground">What the inspections produced, and where each entry stands. Written on site, followed up here.</p>
        </div>
        <label className="block text-xs font-bold">
          Show
          <select className="pcpc-input mt-1 min-h-11 w-full min-w-56" value={scope} onChange={(event) => setScope(event.target.value)}>
            <option value="all">Whole book</option>
            {visits.map((visit) => <option key={visit.id} value={visit.id}>{`${visit.reference}: ${visit.purpose}`}</option>)}
          </select>
        </label>
      </div>

      <div role="group" aria-label="Show entries of kind" className="flex flex-wrap gap-2">
        {(['all', ...KIND_ORDER] as const).map((key) => (
          <button key={key} type="button" aria-pressed={kind === key} onClick={() => setKind(key)} className={`pcpc-btn min-h-11 text-xs ${kind === key ? 'pcpc-btn-primary' : 'pcpc-btn-secondary'}`}>
            {`${key === 'all' ? 'All' : FOLLOW_UP_KIND_LABEL[key]} (${count(key)})`}
          </button>
        ))}
      </div>

      {rows.length === 0 ? (
        <EmptyState title="Nothing to follow up yet">Observations, instructions and suggestions written on an inspection appear here.</EmptyState>
      ) : (
        FOLLOW_UP_GROUPS.map((group) => {
          const items = shown.filter((row) => row.group === group.key);
          return (
            <section key={group.key} aria-label={group.label} className="space-y-2">
              <h2 className="flex items-center gap-2 text-sm font-bold">
                {group.label}
                <span className={`rounded-full px-2 text-xs ${group.key === 'you' && items.length > 0 ? 'bg-attention text-attention-foreground' : 'bg-sunken text-muted-foreground'}`}>{items.length}</span>
              </h2>
              {items.length === 0 ? (
                <p className="rounded-lg border border-dashed border-border px-3 py-3 text-xs text-muted-foreground">{group.empty}</p>
              ) : (
                <ul className="space-y-2">
                  {items.map((row) => (
                    <li key={row.key} className="pcpc-card flex flex-wrap items-center justify-between gap-3 p-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="pcpc-eyebrow">{row.reference}</span>
                          <Badge>{KIND_ONE[row.kind]}</Badge>
                          <Badge tone={row.group === 'you' ? 'warning' : row.group === 'done' ? 'success' : 'info'}>{row.statusLabel}</Badge>
                        </div>
                        <p className="mt-1 line-clamp-2 text-sm font-bold">{row.title}</p>
                        <p className="mt-0.5 text-xs text-muted-foreground">
                          {[row.siteVisitReference ? `Inspection ${row.siteVisitReference}` : null, row.origin, row.waiting || null].filter(Boolean).join(' · ')}
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {row.kind === 'instruction' && row.instructionStatus && (
                          <button
                            type="button"
                            aria-expanded={openKey === row.key}
                            aria-label={`${openKey === row.key ? 'Hide' : 'Show'} replies of ${row.reference}`}
                            onClick={() => setOpenKey(openKey === row.key ? null : row.key)}
                            className="pcpc-btn pcpc-btn-secondary min-h-11 text-xs"
                          >
                            {openKey === row.key ? 'Hide replies' : 'Replies'}
                          </button>
                        )}
                        <Link href={path(followUpHref(row))} className={`pcpc-btn min-h-11 text-xs ${row.group === 'you' ? 'pcpc-btn-primary' : 'pcpc-btn-secondary'}`}>
                          {row.action}
                        </Link>
                      </div>
                      {openKey === row.key && row.instructionStatus && (
                        <div className="basis-full border-t border-border pt-3">
                          <InstructionReplies projectId={projectId} instructionId={row.id} status={row.instructionStatus} canReply={canReply} />
                          <p className="mt-2 text-xs text-muted-foreground">Replies appear here once the contractor writes one. The full entry has the whole history.</p>
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          );
        })
      )}
    </div>
  );
}
