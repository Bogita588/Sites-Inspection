'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { NewProjectDialog } from '@/components/admin/NewProjectDialog';
import { AttentionPanel } from '@/components/home/AttentionPanel';
import { ProjectsPanel } from '@/components/home/ProjectsPanel';
import { SchedulePanel } from '@/components/home/SchedulePanel';
import { OpenInspectionDialog } from '@/components/sim/OpenInspectionDialog';
import { roleLabel } from '@/lib/format';
import { canCreateProject, canDo, isAdmin, membershipsFor, systemRoleLabel } from '@/lib/portal';
import { useMyOverview, useOpenInspection, useProjects } from '@/lib/queries';
import { useSession } from '@/lib/session';
import { useSave } from '@/lib/use-save';
import type { Project } from '@/types/api';

/**
 * The first page. A big panel of project cards (with buttons to start a project or open an inspection), and below it the person's
 * schedule of open inspections and what is waiting on them.
 */
export default function ProjectsPage() {
  const router = useRouter();
  const { session } = useSession();
  const projects = useProjects();
  const overview = useMyOverview();
  const openInspection = useOpenInspection();
  const save = useSave();
  const [creating, setCreating] = useState(false);
  const [opening, setOpening] = useState(false);

  const mayCreate = canCreateProject(session);
  // An inspection can be opened on the projects where the person's role allows it.
  const inspectable = (projects.data ?? []).filter((project) => canDo(session, 'sim_page:open', project.id));
  const roleOn = (project: Project): string => {
    const membership = membershipsFor(session, project.id)[0];
    return membership ? roleLabel(membership.role) : systemRoleLabel(session);
  };
  const firstName = session?.user.fullName.split(' ')[0] ?? '';
  const today = new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });

  return (
    <>
      <div className="mb-4">
        <h1 className="text-xl md:text-2xl">{firstName ? `Hello, ${firstName}` : 'Your projects'}</h1>
        <p className="mt-0.5 text-sm text-muted-foreground">{today}</p>
        {canDo(session, 'organisation:edit') && !isAdmin(session) && (
          <p className="mt-1 text-sm"><Link href="/administration/organisations" className="text-info hover:underline">Organisations</Link></p>
        )}
      </div>

      <ProjectsPanel
        projects={projects.data}
        loading={projects.isPending}
        failed={projects.isError}
        onRetry={() => void projects.refetch()}
        counts={overview.data?.projects ?? []}
        roleOn={roleOn}
        {...(mayCreate ? { onNewProject: () => setCreating(true) } : {})}
        {...(inspectable.length > 0 ? { onNewInspection: () => setOpening(true) } : {})}
      />

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <div className="min-w-0 lg:col-span-2">
          <SchedulePanel inspections={overview.data?.inspections ?? []} />
        </div>
        <AttentionPanel projects={projects.data ?? []} counts={overview.data?.projects ?? []} />
      </div>

      {creating && <NewProjectDialog onClose={() => setCreating(false)} />}
      {opening && (
        <OpenInspectionDialog
          projects={inspectable.map((project) => ({ id: project.id, label: `${project.name} (${project.reference})` }))}
          onClose={() => setOpening(false)}
          onConfirm={async ({ projectId, ...values }) => {
            let target = '';
            await save(async () => {
              const visit = await openInspection.mutateAsync({ projectId: projectId!, ...values });
              target = `/projects/${projectId}/sim/${visit.id}`;
            }, values.startNow === false ? 'Inspection scheduled.' : 'Inspection opened.');
            // Straight to its page, which is open and ready to write on.
            if (target && values.startNow !== false) router.push(target);
          }}
        />
      )}
    </>
  );
}
