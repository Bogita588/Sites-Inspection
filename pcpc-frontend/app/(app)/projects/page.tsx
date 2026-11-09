'use client';

import { Badge } from '@/components/ui/Badge';
import { EmptyState } from '@/components/ui/EmptyState';
import { ResponsiveList, type Column } from '@/components/ui/ResponsiveList';
import { LoadingBlock } from '@/components/ui/Spinner';
import { PHASE_LABEL, STATUS_LABEL, STATUS_TONE, roleLabel } from '@/lib/format';
import { isAdmin, membershipsFor } from '@/lib/portal';
import { useProjects } from '@/lib/queries';
import { useSession } from '@/lib/session';
import type { Project } from '@/types/api';

export default function ProjectsPage() {
  const { session } = useSession();
  const { data, isPending, isError, refetch } = useProjects();

  const roleOn = (project: Project): string => {
    const membership = membershipsFor(session, project.id)[0];
    return membership ? roleLabel(membership.role) : isAdmin(session) ? 'Administrator' : '';
  };

  const columns: Column<Project>[] = [
    { header: 'Project', cell: (p) => p.name },
    { header: 'Reference', cell: (p) => <span className="pcpc-code">{p.reference}</span> },
    { header: 'Location', cell: (p) => p.locationText ?? '' },
    { header: 'Phase', cell: (p) => PHASE_LABEL[p.lifecyclePhase] },
    { header: 'Status', cell: (p) => <Badge tone={STATUS_TONE[p.status]}>{STATUS_LABEL[p.status]}</Badge> },
    { header: 'Your role', cell: roleOn },
  ];

  return (
    <>
      <h1 className="text-xl md:text-2xl">Projects</h1>
      <p className="mt-1 mb-5 text-sm text-muted-foreground">The projects you can work on.</p>

      {isPending ? (
        <LoadingBlock label="Loading projects" />
      ) : isError ? (
        <EmptyState title="Could not load projects" action={<button type="button" className="pcpc-btn pcpc-btn-secondary" onClick={() => void refetch()}>Try again</button>}>
          Check your connection and try again.
        </EmptyState>
      ) : data.length === 0 ? (
        <EmptyState title="No projects yet">You have not been added to a project. Ask an administrator to add you.</EmptyState>
      ) : (
        <ResponsiveList
          label="Projects"
          rows={data}
          rowKey={(p) => p.id}
          href={(p) => `/projects/${p.id}`}
          columns={columns}
          renderCard={(p) => (
            <div className="space-y-2">
              <div className="flex items-start justify-between gap-3">
                <p className="font-bold">{p.name}</p>
                <Badge tone={STATUS_TONE[p.status]}>{STATUS_LABEL[p.status]}</Badge>
              </div>
              <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
                <span className="pcpc-code">{p.reference}</span>
                {p.locationText && <span>{p.locationText}</span>}
              </p>
              <p className="text-xs text-muted-foreground">
                {PHASE_LABEL[p.lifecyclePhase]}
                {roleOn(p) && <> &middot; {roleOn(p)}</>}
              </p>
            </div>
          )}
        />
      )}
    </>
  );
}
