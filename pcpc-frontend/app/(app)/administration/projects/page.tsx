'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';

import { Badge } from '@/components/ui/Badge';
import { EmptyState } from '@/components/ui/EmptyState';
import { NoAccess } from '@/components/ui/NoAccess';
import { ResponsiveList, type Column } from '@/components/ui/ResponsiveList';
import { LoadingBlock } from '@/components/ui/Spinner';
import { PHASE_LABEL, STATUS_LABEL } from '@/lib/format';
import { canDo, isAdmin } from '@/lib/portal';
import { useAdminProjects } from '@/lib/queries';
import { useSession } from '@/lib/session';
import type { ApiAdminProject, ProjectPhase, ProjectStatus } from '@/types/api';

const phase = (key: string) => PHASE_LABEL[key as ProjectPhase] ?? key;
const status = (key: string) => STATUS_LABEL[key as ProjectStatus] ?? key;

/** Every project at a glance, for the administrator: who manages it, how big the team is, and what is open or late. */
export default function AdminProjectsPage() {
  const { session } = useSession();
  const allowed = isAdmin(session) && canDo(session, 'settings:view');
  const { data, isPending, isError, refetch } = useAdminProjects({ enabled: allowed });
  const [search, setSearch] = useState('');
  const [state, setState] = useState('');

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (data ?? []).filter((p) => (!state || p.status === state) && (!q || `${p.reference} ${p.name} ${p.managerName ?? ''}`.toLowerCase().includes(q)));
  }, [data, search, state]);

  if (!allowed) return <NoAccess what="administration" />;

  const columns: Column<ApiAdminProject>[] = [
    { header: 'Project', cell: (p) => <span><span className="font-semibold">{p.name}</span> <span className="text-muted-foreground">{p.reference}</span></span> },
    { header: 'Status', cell: (p) => <Badge tone={p.status === 'active' ? 'success' : 'neutral'}>{status(p.status)}</Badge> },
    { header: 'Phase', cell: (p) => phase(p.lifecyclePhase) },
    { header: 'Manager', cell: (p) => (p.managerName ?? <Badge tone="danger">No manager</Badge>) },
    { header: 'Team', cell: (p) => p.teamSize, numeric: true },
    { header: 'Open', cell: (p) => p.openInstructions, numeric: true },
    { header: 'Late', cell: (p) => (p.lateInstructions > 0 ? <span className="font-bold text-danger">{p.lateInstructions}</span> : 0), numeric: true },
  ];

  return (
    <>
      <p className="text-sm"><Link href="/administration" className="text-info hover:underline">Administration</Link></p>
      <h1 className="mt-1 text-xl md:text-2xl">All projects</h1>
      <p className="mt-1 mb-4 text-sm text-muted-foreground">Open a project to manage its team. &ldquo;Open&rdquo; and &ldquo;Late&rdquo; count issued instructions not yet completed.</p>

      <div className="mb-4 flex flex-wrap gap-3">
        <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search name, reference or manager" aria-label="Search projects" className="pcpc-input min-h-11 w-full sm:max-w-xs" />
        <select value={state} onChange={(e) => setState(e.target.value)} aria-label="Status" className="pcpc-input min-h-11 w-full sm:w-44">
          <option value="">Every status</option>
          {[...new Set((data ?? []).map((p) => p.status))].map((s) => <option key={s} value={s}>{status(s)}</option>)}
        </select>
      </div>

      {isPending ? (
        <LoadingBlock label="Loading projects" />
      ) : isError ? (
        <EmptyState title="Could not load projects" action={<button type="button" className="pcpc-btn pcpc-btn-secondary" onClick={() => void refetch()}>Try again</button>}>
          Check your connection and try again.
        </EmptyState>
      ) : rows.length === 0 ? (
        <EmptyState title="No projects match">Change the search or the status.</EmptyState>
      ) : (
        <ResponsiveList
          label="Projects"
          rows={rows}
          rowKey={(p) => p.id}
          href={(p) => `/projects/${p.id}/team`}
          columns={columns}
          renderCard={(p) => (
            <div className="space-y-1">
              <div className="flex items-start justify-between gap-3">
                <p className="font-bold">{p.name}</p>
                <Badge tone={p.status === 'active' ? 'success' : 'neutral'}>{status(p.status)}</Badge>
              </div>
              <p className="text-sm text-muted-foreground">{p.reference} {'·'} {phase(p.lifecyclePhase)}</p>
              <p className="text-sm">{p.managerName ?? <span className="font-semibold text-danger">No project manager</span>} {'·'} {p.teamSize} in team</p>
              <p className="text-sm text-muted-foreground">{p.openInstructions} open{p.lateInstructions > 0 && <span className="font-bold text-danger">, {p.lateInstructions} late</span>}</p>
            </div>
          )}
        />
      )}
    </>
  );
}
