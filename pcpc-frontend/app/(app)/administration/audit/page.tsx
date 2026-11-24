'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';

import { AuditEntryDialog } from '@/components/admin/AuditEntryDialog';
import { EmptyState } from '@/components/ui/EmptyState';
import { FilterSheet } from '@/components/ui/FilterSheet';
import { NoAccess } from '@/components/ui/NoAccess';
import { ResponsiveList, type Column } from '@/components/ui/ResponsiveList';
import { LoadingBlock } from '@/components/ui/Spinner';
import { auditCsv, humanizeAction, humanizeKind } from '@/lib/audit';
import { formatDateTime } from '@/lib/format';
import { canDo } from '@/lib/portal';
import { useAuditFacets, useAuditLog, useProjects, useUsers } from '@/lib/queries';
import { useSession } from '@/lib/session';
import type { ApiAuditEntry, ApiAuditFilters } from '@/types/api';

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob(['﻿', text], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}

/** The audit trail: who did what and when, narrowed by person, project, action, record and dates, with an export. */
export default function AuditPage() {
  const { session } = useSession();
  const may = canDo(session, 'audit:view');
  const [filters, setFilters] = useState<ApiAuditFilters>({});
  const [typed, setTyped] = useState('');
  const [open, setOpen] = useState<ApiAuditEntry | null>(null);

  const log = useAuditLog(filters, { enabled: may });
  const facets = useAuditFacets({ enabled: may });
  const users = useUsers({ enabled: may });
  const projects = useProjects();

  const rows = useMemo(() => log.data?.pages.flatMap((p) => p.items) ?? [], [log.data]);
  const total = log.data?.pages[0]?.total ?? 0;
  if (!may) return <NoAccess what="the audit log" />;

  const set = (patch: Partial<ApiAuditFilters>) => setFilters((current) => Object.fromEntries(Object.entries({ ...current, ...patch }).filter(([, v]) => v)) as ApiAuditFilters);
  const narrowed = Object.keys(filters).length > 0;

  const columns: Column<ApiAuditEntry>[] = [
    { header: 'When', cell: (e) => formatDateTime(e.occurredAt) },
    { header: 'Who', cell: (e) => e.actorName ?? 'System' },
    { header: 'Action', cell: (e) => <span className="font-semibold">{humanizeAction(e.action)}</span> },
    { header: 'Record', cell: (e) => humanizeKind(e.entityType) },
    { header: 'Project', cell: (e) => (e.projectReference ? `${e.projectReference} ${e.projectName ?? ''}` : '—') },
  ];

  return (
    <>
      <p className="text-sm"><Link href="/administration" className="text-info hover:underline">Administration</Link></p>
      <div className="mt-1 mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl md:text-2xl">Audit log</h1>
          <p className="mt-1 text-sm text-muted-foreground">Every important change, who made it and when. Entries cannot be edited or deleted.</p>
        </div>
        <button type="button" disabled={rows.length === 0} onClick={() => download(`audit-log-${new Date().toISOString().slice(0, 10)}.csv`, auditCsv(rows))} className="pcpc-btn pcpc-btn-secondary min-h-11 disabled:opacity-60">
          Export {rows.length > 0 ? `${rows.length} shown` : ''} to CSV
        </button>
      </div>

      <form
        role="search"
        aria-label="Filter the audit log"
        className="pcpc-card mb-4 grid gap-3 p-3 sm:grid-cols-2 lg:grid-cols-4"
        onSubmit={(event) => {
          event.preventDefault();
          set({ q: typed.trim() });
        }}
      >
        <input type="search" enterKeyHint="search" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="Search words or a name" aria-label="Search" className="pcpc-input" />
        <FilterSheet activeCount={Object.keys(filters).filter((key) => key !== 'q').length}>
        <select aria-label="Person" value={filters.actorUserId ?? ''} onChange={(e) => set({ actorUserId: e.target.value })} className="pcpc-input">
          <option value="">Anyone</option>
          {(users.data ?? []).map((u) => <option key={u.id} value={u.id}>{u.fullName}</option>)}
        </select>
        <select aria-label="Project" value={filters.projectId ?? ''} onChange={(e) => set({ projectId: e.target.value })} className="pcpc-input">
          <option value="">Any project</option>
          {(projects.data ?? []).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        <select aria-label="Action" value={filters.action ?? ''} onChange={(e) => set({ action: e.target.value })} className="pcpc-input">
          <option value="">Any action</option>
          {(facets.data?.actions ?? []).map((a) => <option key={a} value={a}>{humanizeAction(a)}</option>)}
        </select>
        <select aria-label="Kind of record" value={filters.entityType ?? ''} onChange={(e) => set({ entityType: e.target.value })} className="pcpc-input">
          <option value="">Any record</option>
          {(facets.data?.entityTypes ?? []).map((k) => <option key={k} value={k}>{humanizeKind(k)}</option>)}
        </select>
        <label className="flex items-center justify-between gap-2 text-sm md:justify-start">From <input type="date" value={filters.from ?? ''} onChange={(e) => set({ from: e.target.value })} className="pcpc-input" /></label>
        <label className="flex items-center justify-between gap-2 text-sm md:justify-start">To <input type="date" value={filters.to ?? ''} onChange={(e) => set({ to: e.target.value })} className="pcpc-input" /></label>
        </FilterSheet>
        <div className="flex gap-2">
          <button type="submit" className="pcpc-btn pcpc-btn-primary min-h-11">Search</button>
          {narrowed && (
            <button type="button" className="pcpc-btn pcpc-btn-secondary min-h-11" onClick={() => { setFilters({}); setTyped(''); }}>Clear</button>
          )}
        </div>
      </form>

      {log.isPending ? (
        <LoadingBlock label="Loading the audit log" />
      ) : log.isError ? (
        <EmptyState title="Could not load the audit log" action={<button type="button" className="pcpc-btn pcpc-btn-secondary" onClick={() => void log.refetch()}>Try again</button>}>
          Check your connection and try again.
        </EmptyState>
      ) : rows.length === 0 ? (
        <EmptyState title="No entries match">{narrowed ? 'Try fewer filters.' : 'Nothing has been recorded yet.'}</EmptyState>
      ) : (
        <>
          <p className="mb-2 text-xs text-muted-foreground" role="status">Showing {rows.length} of {total}</p>
          <ResponsiveList
            label="Audit entries"
            rows={rows}
            rowKey={(e) => e.id}
            columns={columns}
            onSelect={setOpen}
            renderCard={(e) => (
              <div className="space-y-1">
                <p className="font-bold">{humanizeAction(e.action)}</p>
                <p className="text-sm text-muted-foreground">{e.actorName ?? 'System'} &middot; {formatDateTime(e.occurredAt)}</p>
                <p className="text-xs text-muted-foreground">{humanizeKind(e.entityType)}{e.projectReference ? ` · ${e.projectReference}` : ''}</p>
              </div>
            )}
          />
          {log.hasNextPage && (
            <div className="mt-4 flex justify-center">
              <button type="button" disabled={log.isFetchingNextPage} onClick={() => void log.fetchNextPage()} className="pcpc-btn pcpc-btn-secondary min-h-11">
                {log.isFetchingNextPage ? 'Loading…' : 'Show more'}
              </button>
            </div>
          )}
        </>
      )}

      {open && <AuditEntryDialog entry={open} onClose={() => setOpen(null)} />}
    </>
  );
}
