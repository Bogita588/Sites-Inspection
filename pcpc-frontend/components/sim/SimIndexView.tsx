'use client';

import Link from 'next/link';
import { useState } from 'react';

import { DownloadBookDialog } from '@/components/sim/DownloadBookDialog';
import { AttachmentImage } from '@/components/ui/AttachmentImage';
import { Badge } from '@/components/ui/Badge';
import { EmptyState } from '@/components/ui/EmptyState';
import { Icon } from '@/components/ui/Icon';
import { SIM_STATE_LABEL, SIM_STATE_TONE, VISIT_TYPE_LABEL, formatDate, isOpenVisit, isOverdueVisit, isScheduledVisit } from '@/lib/format';
import type { ApiSimIndexEntry } from '@/types/api';
import { useProjectPath } from '@/lib/project-route';

type Filter = 'all' | 'scheduled' | 'open' | 'closed';

const MATCHES: Record<Filter, (page: ApiSimIndexEntry) => boolean> = {
  all: () => true,
  scheduled: (page) => isScheduledVisit(page.status),
  open: (page) => isOpenVisit(page.status),
  closed: (page) => !isOpenVisit(page.status) && !isScheduledVisit(page.status),
};

// Pages with something waiting on the person first, then open pages (that is where the work is), then scheduled ones, then closed ones; newest first within each.
const rank = (page: ApiSimIndexEntry): number => (isOpenVisit(page.status) ? 0 : isScheduledVisit(page.status) ? 1 : 2);
export const sortPages = (pages: ApiSimIndexEntry[]): ApiSimIndexEntry[] =>
  [...pages].sort((a, b) => (b.awaitingYou ?? 0) - (a.awaitingYou ?? 0) || rank(a) - rank(b) || b.createdAt.localeCompare(a.createdAt));

interface Props {
  projectId: string;
  pages: ApiSimIndexEntry[];
  /** May this person open a new inspection? (Everyone on the project except the client.) */
  mayOpen: boolean;
  onOpen: () => void;
  /** Called when the project manager or a consultant chooses to close an inspection. */
  onClosePage: (page: ApiSimIndexEntry) => void;
  /** Called when someone on site starts a scheduled inspection. */
  onStart?: (page: ApiSimIndexEntry) => void;
  /** Called when someone cancels a scheduled inspection that will not take place. */
  onCancelPage?: (page: ApiSimIndexEntry) => void;
  /** The name of the person who closed an inspection. */
  closedByName?: (userId: string) => string | undefined;
  /** How many instructions on the project are waiting on this person. */
  waiting?: number;
}

/** A project's Site Instruction Book: one Site Instruction Manual sheet for every inspection. */
export function SimIndexView({ projectId, pages, mayOpen, onOpen, onClosePage, onStart, onCancelPage, closedByName, waiting = 0 }: Props) {
  const path = useProjectPath(projectId);
  const [filter, setFilter] = useState<Filter>('all');
  const [printing, setPrinting] = useState(false);
  const shown = sortPages(pages).filter(MATCHES[filter]);
  const count = (key: Filter) => pages.filter(MATCHES[key]).length;
  const newButton = mayOpen && (
    <button type="button" className="pcpc-btn pcpc-btn-primary min-h-11 text-xs" onClick={onOpen}>
      <Icon name="plus" className="size-4" />
      New inspection
    </button>
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold">Site Instruction Book</h1>
          <p className="text-xs text-muted-foreground">One page for every inspection. Everyone on the project can read it; each entry is shown only to its audience.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {pages.length > 0 && (
            <button type="button" className="pcpc-btn pcpc-btn-secondary min-h-11 text-xs" onClick={() => setPrinting(true)}>
              <Icon name="file" className="size-4" />
              Download book (PDF)
            </button>
          )}
          {newButton}
        </div>
      </div>
      {waiting > 0 && (
        <section aria-label="Waiting for you" className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-warning/40 bg-warning-soft p-3">
          <p className="text-sm font-bold">{waiting === 1 ? '1 instruction is waiting for you' : `${waiting} instructions are waiting for you`}</p>
          <Link href={path('/sim/instructions?waiting=1')} className="pcpc-btn pcpc-btn-primary min-h-11 text-xs">Show them</Link>
        </section>
      )}
      {printing && <DownloadBookDialog projectId={projectId} onClose={() => setPrinting(false)} />}

      {pages.length === 0 ? (
        <EmptyState title="No inspections yet">{mayOpen ? 'Open the first inspection. Its Site Instruction Manual sheet is ready to write on at once.' : 'When an inspection is opened, its page appears here.'}</EmptyState>
      ) : (
        <>
          <div role="group" aria-label="Show pages" className="flex flex-wrap gap-2">
            {(['all', 'scheduled', 'open', 'closed'] as const).map((key) => (
              <button key={key} type="button" aria-pressed={filter === key} onClick={() => setFilter(key)} className={`pcpc-btn min-h-11 text-xs ${filter === key ? 'pcpc-btn-primary' : 'pcpc-btn-secondary'}`}>
                {`${{ all: 'All', scheduled: 'Scheduled', open: 'Open', closed: 'Closed' }[key]} (${count(key)})`}
              </button>
            ))}
          </div>

          {shown.length === 0 ? (
            <p className="rounded-lg border border-dashed border-border px-3 py-6 text-center text-xs text-muted-foreground">No pages here.</p>
          ) : (
            <ul className="grid gap-3 md:grid-cols-2">
              {shown.map((page) => (
                <li key={page.id} className="pcpc-card flex gap-3 bg-card p-4">
                  <div className="size-20 shrink-0 overflow-hidden rounded-md border border-border bg-surface sm:size-24">
                    {page.coverAttachmentId ? (
                      <AttachmentImage projectId={projectId} attachmentId={page.coverAttachmentId} links={page.coverLinks} alt={`First page of the paper manual for ${page.reference}`} className="size-full object-cover" />
                    ) : (
                      <span className="flex size-full flex-col items-center justify-center gap-1 px-1 text-center text-xs font-semibold text-muted-foreground">
                        <Icon name="camera" className="size-5" />
                        No paper pages yet
                      </span>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="pcpc-eyebrow">{page.reference}</span>
                      <Badge tone={SIM_STATE_TONE[page.status]}>{SIM_STATE_LABEL[page.status]}</Badge>
                      <Badge>{VISIT_TYPE_LABEL[page.visitType]}</Badge>
                      {isOverdueVisit(page.status, page.scheduledAt) && <Badge tone="danger">Overdue</Badge>}
                      {(page.awaitingYou ?? 0) > 0 && <Badge tone="warning">{`${page.awaitingYou} waiting for you`}</Badge>}
                    </div>
                    <h2 className="mt-1 text-sm font-bold">{page.purpose}</h2>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {[page.locationText, page.completedAt ? `Closed ${formatDate(page.completedAt)}${page.decidedBy && closedByName?.(page.decidedBy) ? ` by ${closedByName(page.decidedBy)}` : ''}` : page.scheduledAt ? `${isScheduledVisit(page.status) ? 'Planned for ' : ''}${formatDate(page.scheduledAt)}` : null].filter(Boolean).join(' \u00b7 ')}
                    </p>
                    <p className="mt-2 text-xs text-muted-foreground" aria-label="What is recorded">
                      {`${page.counts.observations} observations \u00b7 ${page.counts.instructions} instructions \u00b7 ${page.counts.suggestions ? `${page.counts.suggestions} ${page.counts.suggestions === 1 ? 'suggestion' : 'suggestions'} \u00b7 ` : ''}${page.counts.pages} ${page.counts.pages === 1 ? 'paper page' : 'paper pages'}`}
                    </p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <Link href={path(`/sim/${page.id}`)} className="pcpc-btn pcpc-btn-secondary min-h-11 text-xs">
                        {(page.awaitingYou ?? 0) > 0 ? 'Open and act' : page.canWrite ? 'Open and write' : 'Open page'}
                      </Link>
                      {page.canStart && onStart && (
                        <button type="button" className="pcpc-btn pcpc-btn-primary min-h-11 text-xs" onClick={() => onStart(page)}>Start on site</button>
                      )}
                      {page.canCancel && onCancelPage && (
                        <button type="button" className="pcpc-btn pcpc-btn-secondary min-h-11 text-xs" onClick={() => onCancelPage(page)}>Cancel inspection</button>
                      )}
                      {page.canClose && (
                        <button type="button" className="pcpc-btn pcpc-btn-secondary min-h-11 text-xs" onClick={() => onClosePage(page)}>Close inspection</button>
                      )}
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}
