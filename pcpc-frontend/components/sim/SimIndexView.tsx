'use client';

import Link from 'next/link';
import { useState } from 'react';

import { Badge } from '@/components/ui/Badge';
import { EmptyState } from '@/components/ui/EmptyState';
import { SIM_STATE_LABEL, SIM_STATE_TONE, VISIT_TYPE_LABEL, formatDate } from '@/lib/format';
import type { ApiSimIndexEntry, SiteVisitStatus } from '@/types/api';

type Filter = 'all' | 'open' | 'waiting' | 'completed';

const MATCHES: Record<Filter, (status: SiteVisitStatus) => boolean> = {
  all: () => true,
  open: (status) => status === 'approved',
  waiting: (status) => status === 'requested',
  completed: (status) => status === 'completed',
};

// Open pages first (that is where the work is), then those waiting, then the rest; newest first within each.
const ORDER: Record<SiteVisitStatus, number> = { approved: 0, requested: 1, completed: 2, rejected: 3, cancelled: 4 };
export const sortPages = (pages: ApiSimIndexEntry[]): ApiSimIndexEntry[] =>
  [...pages].sort((a, b) => ORDER[a.status] - ORDER[b.status] || b.createdAt.localeCompare(a.createdAt));

interface Props {
  projectId: string;
  pages: ApiSimIndexEntry[];
}

/** A project's Site Instruction Manual: one page for every site visit. */
export function SimIndexView({ projectId, pages }: Props) {
  const [filter, setFilter] = useState<Filter>('all');
  const shown = sortPages(pages).filter((page) => MATCHES[filter](page.status));
  const count = (key: Filter) => pages.filter((page) => MATCHES[key](page.status)).length;

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-lg font-bold">Site Instruction Manual</h1>
        <p className="text-xs text-muted-foreground">One page for every site visit. Everyone on the project can read it; each entry is shown only to its audience.</p>
      </div>

      {pages.length === 0 ? (
        <EmptyState
          title="No visits yet"
          action={<Link href={`/projects/${projectId}/site-visits`} className="pcpc-btn pcpc-btn-primary min-h-11 text-xs">Go to site visits</Link>}
        >
          Request a site visit. When the project manager opens it, its page appears here, ready to write on.
        </EmptyState>
      ) : (
        <>
          <div role="group" aria-label="Show pages" className="flex flex-wrap gap-2">
            {(['all', 'open', 'waiting', 'completed'] as const).map((key) => (
              <button key={key} type="button" aria-pressed={filter === key} onClick={() => setFilter(key)}
                className={`pcpc-btn min-h-11 text-xs ${filter === key ? 'pcpc-btn-primary' : 'pcpc-btn-secondary'}`}>
                {`${{ all: 'All', open: 'Open', waiting: 'Waiting', completed: 'Completed' }[key]} (${count(key)})`}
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
                    {page.canWrite && <Badge tone="brand">You can write here</Badge>}
                  </div>
                  <h2 className="mt-1 text-sm font-bold">{page.purpose}</h2>
                  <p className="mt-0.5 text-2xs text-muted-foreground">
                    {[page.locationText, page.completedAt ? `Completed ${formatDate(page.completedAt)}` : page.scheduledAt ? formatDate(page.scheduledAt) : null].filter(Boolean).join(' · ')}
                  </p>
                  <p className="mt-2 text-xs text-muted-foreground" aria-label="What is recorded">
                    {`${page.counts.observations} observations · ${page.counts.defects} defects · ${page.counts.instructions} instructions`}
                  </p>
                  <Link href={`/projects/${projectId}/sim/${page.id}`} className="pcpc-btn pcpc-btn-secondary mt-3 min-h-11 text-xs">
                    {page.canWrite ? 'Open and write' : 'Open page'}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}
