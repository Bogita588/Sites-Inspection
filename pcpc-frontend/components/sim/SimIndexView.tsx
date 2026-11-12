'use client';

import Link from 'next/link';
import { useState } from 'react';

import { Badge } from '@/components/ui/Badge';
import { EmptyState } from '@/components/ui/EmptyState';
import { Icon } from '@/components/ui/Icon';
import { SIM_STATE_LABEL, SIM_STATE_TONE, VISIT_TYPE_LABEL, formatDate, isOpenVisit } from '@/lib/format';
import type { ApiSimIndexEntry } from '@/types/api';

type Filter = 'all' | 'open' | 'closed';

const MATCHES: Record<Filter, (page: ApiSimIndexEntry) => boolean> = {
  all: () => true,
  open: (page) => isOpenVisit(page.status),
  closed: (page) => !isOpenVisit(page.status),
};

// Open pages first (that is where the work is), then closed ones; newest first within each.
export const sortPages = (pages: ApiSimIndexEntry[]): ApiSimIndexEntry[] =>
  [...pages].sort((a, b) => Number(isOpenVisit(b.status)) - Number(isOpenVisit(a.status)) || b.createdAt.localeCompare(a.createdAt));

interface Props {
  projectId: string;
  pages: ApiSimIndexEntry[];
  /** May this person open a new inspection? (Everyone on the project except the client.) */
  mayOpen: boolean;
  onOpen: () => void;
  /** Called when the project manager chooses to close an inspection. */
  onClosePage: (page: ApiSimIndexEntry) => void;
}

/** A project's Site Instruction Manual: one page for every inspection. */
export function SimIndexView({ projectId, pages, mayOpen, onOpen, onClosePage }: Props) {
  const [filter, setFilter] = useState<Filter>('all');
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
          <h1 className="text-lg font-bold">Site Instruction Manual</h1>
          <p className="text-xs text-muted-foreground">One page for every inspection. Everyone on the project can read it; each entry is shown only to its audience.</p>
        </div>
        {newButton}
      </div>

      {pages.length === 0 ? (
        <EmptyState title="No inspections yet">{mayOpen ? 'Open the first inspection. Its SIM page is ready to write on at once.' : 'When an inspection is opened, its page appears here.'}</EmptyState>
      ) : (
        <>
          <div role="group" aria-label="Show pages" className="flex flex-wrap gap-2">
            {(['all', 'open', 'closed'] as const).map((key) => (
              <button key={key} type="button" aria-pressed={filter === key} onClick={() => setFilter(key)} className={`pcpc-btn min-h-11 text-xs ${filter === key ? 'pcpc-btn-primary' : 'pcpc-btn-secondary'}`}>
                {`${{ all: 'All', open: 'Open', closed: 'Closed' }[key]} (${count(key)})`}
              </button>
            ))}
          </div>

          {shown.length === 0 ? (
            <p className="rounded-lg border border-dashed border-border px-3 py-6 text-center text-xs text-muted-foreground">No pages here.</p>
          ) : (
            <ul className="grid gap-3 md:grid-cols-2">
              {shown.map((page) => (
                <li key={page.id} className="pcpc-card bg-card p-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="pcpc-eyebrow">{page.reference}</span>
                    <Badge tone={SIM_STATE_TONE[page.status]}>{SIM_STATE_LABEL[page.status]}</Badge>
                    <Badge>{VISIT_TYPE_LABEL[page.visitType]}</Badge>
                  </div>
                  <h2 className="mt-1 text-sm font-bold">{page.purpose}</h2>
                  <p className="mt-0.5 text-2xs text-muted-foreground">
                    {[page.locationText, page.completedAt ? `Closed ${formatDate(page.completedAt)}` : page.scheduledAt ? formatDate(page.scheduledAt) : null].filter(Boolean).join(' · ')}
                  </p>
                  <p className="mt-2 text-xs text-muted-foreground" aria-label="What is recorded">
                    {`${page.counts.observations} observations · ${page.counts.instructions} instructions`}
                  </p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Link href={`/projects/${projectId}/sim/${page.id}`} className="pcpc-btn pcpc-btn-secondary min-h-11 text-xs">
                      {page.canWrite ? 'Open and write' : 'Open page'}
                    </Link>
                    {page.canClose && (
                      <button type="button" className="pcpc-btn pcpc-btn-secondary min-h-11 text-xs" onClick={() => onClosePage(page)}>Close inspection</button>
                    )}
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
