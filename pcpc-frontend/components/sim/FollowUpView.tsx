'use client';

import { useEffect, useState } from 'react';

import { InstructionInline, ObservationInline, SuggestionInline } from '@/components/sim/FollowUpDetail';
import { Badge } from '@/components/ui/Badge';
import { EmptyState } from '@/components/ui/EmptyState';
import { FOLLOW_UP_GROUPS, FOLLOW_UP_KIND_LABEL, filterFollowUp, type FollowUpGroup, type FollowUpKind, type FollowUpRow } from '@/lib/follow-up';

type KindFilter = FollowUpKind | 'all';
type View = FollowUpGroup | 'all';

const KIND_ORDER: FollowUpKind[] = ['instruction', 'observation', 'suggestion'];
const KIND_ONE: Record<FollowUpKind, string> = { instruction: 'Instruction', observation: 'Observation', suggestion: 'Suggestion' };

interface Props {
  projectId: string;
  rows: FollowUpRow[];
  /** The inspections of the project, for the scope choice. */
  visits: { id: string; reference: string; purpose: string }[];
  /** The inspection to start on (from the address), or "all" for the whole book. */
  initialScope?: string;
  /** The entry to open in place at once (a link from the bell, an email or the menu). */
  initialOpen?: string | null;
}

/**
 * Off site, the team follows up what the inspections produced, together, in one place. Each entry is a card that says where it stands and gives the
 * one thing this person does next; it opens in place to its words, its photographs, what happened and the buttons for what this person may do, so
 * nobody leaves the list and no dialog covers it. Three groups: what waits on you, what waits on others, and what is done.
 */
export function FollowUpView({ projectId, rows, visits, initialScope = 'all', initialOpen = null }: Props) {
  const [scope, setScope] = useState(visits.some((visit) => visit.id === initialScope) ? initialScope : 'all');
  const [kind, setKind] = useState<KindFilter>('all');
  const [view, setView] = useState<View>('all');
  const [words, setWords] = useState('');
  // The row opened in place. A link from outside opens its row at once.
  const fromLink = initialOpen ? rows.find((row) => row.id === initialOpen) : undefined;
  const [openKey, setOpenKey] = useState<string | null>(fromLink?.key ?? null);
  const [showDone, setShowDone] = useState(false);

  useEffect(() => {
    if (!fromLink) return;
    document.getElementById(`follow-up-${fromLink.key}`)?.scrollIntoView?.({ block: 'start' });
  }, [fromLink]);

  const needle = words.trim().toLowerCase();
  const matches = (row: FollowUpRow) => !needle || [row.reference, row.title, row.statusLabel, row.waiting].some((text) => text.toLowerCase().includes(needle));
  const base = filterFollowUp(rows, scope, kind).filter(matches);
  const count = (group: View) => (group === 'all' ? base.length : base.filter((row) => row.group === group).length);
  const kindCount = (key: KindFilter) => filterFollowUp(rows, scope, key).filter(matches).length;
  const openRow = openKey ? rows.find((row) => row.key === openKey) : undefined;

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold">Follow-up</h1>
        <p className="mt-1 text-sm text-muted-foreground">What the inspections produced, and where each thing stands. Use this when you are not on site.</p>
        <p className="text-sm text-muted-foreground">Nothing here changes an inspection page: those are locked once closed.</p>
      </div>

      <div className="grid gap-3 sm:grid-cols-[minmax(0,18rem)_1fr]">
        <label className="block text-xs font-bold">
          Show
          <select className="pcpc-input mt-1 min-h-11 w-full" value={scope} onChange={(event) => setScope(event.target.value)}>
            <option value="all">{`Whole book (all ${visits.length} inspections)`}</option>
            {visits.map((visit) => <option key={visit.id} value={visit.id}>{`${visit.reference}: ${visit.purpose}`}</option>)}
          </select>
        </label>
        <label className="block text-xs font-bold">
          Search
          <input type="search" className="pcpc-input mt-1 min-h-11 w-full" placeholder="Reference or words" value={words} onChange={(event) => setWords(event.target.value)} />
        </label>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div role="group" aria-label="Where it stands" className="flex flex-wrap gap-2">
          {([['you', 'Waiting on me'], ['others', 'Waiting on others'], ['done', 'Done'], ['all', 'All']] as const).map(([key, label]) => (
            <button key={key} type="button" aria-pressed={view === key} onClick={() => setView(key)} className={`pcpc-btn min-h-11 text-xs ${view === key ? 'pcpc-btn-primary' : 'pcpc-btn-secondary'}`}>
              {`${label} (${count(key)})`}
            </button>
          ))}
        </div>
        <span className="mx-1 hidden h-6 w-px bg-border sm:block" aria-hidden="true" />
        <div role="group" aria-label="Type" className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-muted-foreground">Type:</span>
          {KIND_ORDER.map((key) => (
            <button key={key} type="button" aria-pressed={kind === key} onClick={() => setKind(kind === key ? 'all' : key)} className={`pcpc-btn min-h-11 text-xs ${kind === key ? 'pcpc-btn-primary' : 'pcpc-btn-secondary'}`}>
              {`${FOLLOW_UP_KIND_LABEL[key]} (${kindCount(key)})`}
            </button>
          ))}
        </div>
      </div>

      {rows.length === 0 ? (
        <EmptyState title="Nothing to follow up yet">Observations, instructions and suggestions written on an inspection appear here.</EmptyState>
      ) : (
        FOLLOW_UP_GROUPS.filter((group) => view === 'all' || view === group.key).map((group) => {
          const items = base.filter((row) => row.group === group.key);
          // What is done stays folded away until asked for (or until a link opens one of its rows).
          const folded = group.key === 'done' && view !== 'done' && !showDone && openRow?.group !== 'done' && items.length > 0;
          return (
            <section key={group.key} aria-label={group.label} className="space-y-3">
              <h2 className="flex items-center gap-2 text-base font-bold">
                {group.label}
                <span className={`rounded-full px-2 text-xs ${group.key === 'you' && items.length > 0 ? 'bg-attention text-attention-foreground' : 'bg-sunken text-muted-foreground'}`}>{items.length}</span>
              </h2>
              {items.length === 0 ? (
                <p className="rounded-lg border border-dashed border-border px-3 py-3 text-xs text-muted-foreground">{group.empty}</p>
              ) : folded ? (
                <button type="button" onClick={() => setShowDone(true)} className="pcpc-btn pcpc-btn-secondary min-h-11 text-xs">{`Show the ${items.length} completed items`}</button>
              ) : (
                <ul className="space-y-3">
                  {items.map((row) => {
                    const open = openKey === row.key;
                    return (
                      <li key={row.key} id={`follow-up-${row.key}`} className={`pcpc-card p-4 ${row.group === 'you' ? 'border-attention' : ''}`}>
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2 text-xs">
                              <span className="pcpc-eyebrow">{row.reference}</span>
                              <Badge>{KIND_ONE[row.kind]}</Badge>
                              <span className="text-muted-foreground">{[row.typeLine, row.siteVisitReference ? `from ${row.siteVisitReference}` : null, row.origin].filter(Boolean).join(' · ')}</span>
                            </div>
                            <p className="mt-1 text-base font-bold">{row.title}</p>
                            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs">
                              <Badge tone={row.group === 'you' ? 'warning' : row.group === 'done' ? 'success' : 'info'}>{row.statusLabel}</Badge>
                              {row.waiting && <span className="text-muted-foreground">{row.waiting}</span>}
                            </div>
                          </div>
                          <button
                            type="button"
                            aria-expanded={open}
                            aria-label={`${open ? 'Hide' : row.action} ${row.reference}`}
                            onClick={() => setOpenKey(open ? null : row.key)}
                            className={`pcpc-btn min-h-11 text-sm ${row.group === 'you' ? 'pcpc-btn-primary' : 'pcpc-btn-secondary'}`}
                          >
                            {open ? 'Hide' : row.action}
                          </button>
                        </div>
                        {open && (
                          <div className="mt-3 border-t border-border pt-3">
                            {row.kind === 'instruction' && <InstructionInline projectId={projectId} instructionId={row.id} onClose={() => setOpenKey(null)} />}
                            {row.kind === 'suggestion' && row.suggestion && <SuggestionInline projectId={projectId} suggestion={row.suggestion} {...(row.instructionReference ? { instructionReference: row.instructionReference } : {})} />}
                            {row.kind === 'observation' && row.observation && <ObservationInline projectId={projectId} observation={row.observation} {...(row.instructionReference ? { instructionReference: row.instructionReference } : {})} />}
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          );
        })
      )}
    </div>
  );
}
