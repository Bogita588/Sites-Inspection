'use client';

import { useParams } from 'next/navigation';

import { Badge } from '@/components/ui/Badge';
import { EmptyState } from '@/components/ui/EmptyState';
import { ResponsiveList, type Column } from '@/components/ui/ResponsiveList';
import { LoadingBlock } from '@/components/ui/Spinner';
import { ORG_ROLE_LABEL, roleLabel } from '@/lib/format';
import { useMembers } from '@/lib/queries';
import type { ProjectMember } from '@/types/api';

export default function TeamPage() {
  const { projectId } = useParams<{ projectId: string }>();
  const { data, isPending, isError } = useMembers(projectId);

  const columns: Column<ProjectMember>[] = [
    { header: 'Name', cell: (m) => m.fullName },
    { header: 'Role', cell: (m) => roleLabel(m.role) },
    { header: 'Organisation', cell: (m) => m.organisationName },
    { header: 'Email', cell: (m) => m.email },
    { header: 'Status', cell: (m) => <Badge tone={m.status === 'active' ? 'success' : 'neutral'}>{m.status === 'active' ? 'Active' : 'Ended'}</Badge> },
  ];

  return (
    <>
      <h1 className="text-xl md:text-2xl">Team</h1>
      <p className="mt-1 mb-5 text-sm text-muted-foreground">People working on this project.</p>
      {isPending ? (
        <LoadingBlock label="Loading team" />
      ) : isError ? (
        <EmptyState title="Could not load the team">You may not have access to this list.</EmptyState>
      ) : data.length === 0 ? (
        <EmptyState title="No members yet">Ask an administrator to add people to this project.</EmptyState>
      ) : (
        <ResponsiveList
          label="Team"
          rows={data}
          rowKey={(m) => m.id}
          columns={columns}
          renderCard={(m) => (
            <div className="space-y-1">
              <div className="flex items-start justify-between gap-3">
                <p className="font-bold">{m.fullName}</p>
                <Badge tone={m.status === 'active' ? 'success' : 'neutral'}>{m.status === 'active' ? 'Active' : 'Ended'}</Badge>
              </div>
              <p className="text-sm">{roleLabel(m.role)} &middot; {ORG_ROLE_LABEL[m.organisationRole]}</p>
              <p className="truncate text-sm text-muted-foreground">{m.organisationName}</p>
              <a href={`mailto:${m.email}`} className="inline-block text-sm text-info underline-offset-2 hover:underline">{m.email}</a>
            </div>
          )}
        />
      )}
    </>
  );
}
