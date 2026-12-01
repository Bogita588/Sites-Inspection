'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { ChangePhaseDialog, todayInNairobi } from '@/components/projects/ChangePhaseDialog';
import { ClerkToday } from '@/components/overview/ClerkToday';
import { ProjectHero } from '@/components/projects/ProjectHero';
import { OpenInspectionDialog } from '@/components/sim/OpenInspectionDialog';
import { phaseSince } from '@/lib/project-hero';
import { PhaseNudge } from '@/components/projects/PhaseNudge';
import { PhaseHistory } from '@/components/projects/PhaseHistory';
import { OverviewView } from '@/components/overview/OverviewView';
import { LoadFailed } from '@/components/inspection/PageStates';
import { EmptyState } from '@/components/ui/EmptyState';
import { LoadingBlock } from '@/components/ui/Spinner';
import { ORG_ROLE_LABEL, roleLabel } from '@/lib/format';
import { canDo, hasSystemPermission, membershipsFor, portalForProject } from '@/lib/portal';
import { useMembers, useOpenInspection, usePhaseHistory, useProject, useProjectOverview } from '@/lib/queries';
import { useSession } from '@/lib/session';
import { useSave } from '@/lib/use-save';
import { useProjectId } from '@/lib/project-route';
import type { OrganisationRole, ProjectPhase } from '@/types/api';

/** Each kind of organisation has its own tint, so the consultants, the contractor and the client are told apart at a glance. */
const ORG_TINT: Record<OrganisationRole, string> = {
  consultant: 'border-indigo-500/30 border-l-indigo-500 bg-indigo-500/10',
  contractor: 'border-amber-500/30 border-l-amber-500 bg-amber-500/10',
  client: 'border-teal-500/30 border-l-teal-500 bg-teal-500/10',
  beneficiary: 'border-rose-500/30 border-l-rose-500 bg-rose-500/10',
};

export default function ProjectOverviewPage() {
  const projectId = useProjectId();
  const { session } = useSession();
  const { data: project, isPending, isError } = useProject(projectId);
  const overview = useProjectOverview(projectId);
  // The phase history is PLENG's; contractors and clients see the current phase only.
  const isPleng = portalForProject(session, projectId) === 'internal';
  const history = usePhaseHistory(projectId, isPleng);
  const members = useMembers(projectId, { enabled: isPleng });
  const router = useRouter();
  const openInspection = useOpenInspection();
  const save = useSave();
  const [opening, setOpening] = useState(false);
  const [changingPhase, setChangingPhase] = useState(false);
  const [suggested, setSuggested] = useState<ProjectPhase | undefined>(undefined);

  if (isPending) return <LoadingBlock label="Loading project" />;
  if (isError) {
    return (
      <EmptyState title="Project not available" action={<Link href="/projects" className="pcpc-btn pcpc-btn-secondary">Back to projects</Link>}>
        It may not exist, or you may not have access to it.
      </EmptyState>
    );
  }

  const membership = membershipsFor(session, projectId)[0];
  // The project manager, the Project Lead and the ICT administrator move a project between phases; only the last two reopen a closed one.
  const mayChangePhase = canDo(session, 'project:update_phase', projectId) && (project.lifecyclePhase !== 'closed' || hasSystemPermission(session, 'project:edit'));
  const today = todayInNairobi();
  // Anyone whose role may open an inspection can start one from here; a closed project is read-only.
  const mayOpenInspection = canDo(session, 'sim_page:open', projectId) && project.lifecyclePhase !== 'closed';
  // The clerk of works is on site with a phone: their screen opens on what they have to do, not on the project's background.
  const isClerk = membership?.role === 'clerk_of_works';

  return (
    <>
      {isClerk ? (
        overview.data ? (
          <ClerkToday projectId={projectId} data={overview.data} project={{ reference: project.reference, name: project.name, phase: project.lifecyclePhase }} {...(mayOpenInspection ? { onNewInspection: () => setOpening(true) } : {})} />
        ) : (
          <LoadingBlock label="Loading your work" />
        )
      ) : (
      <ProjectHero
        reference={project.reference}
        name={project.name}
        location={[project.locationText, project.county ? `${project.county} County` : null].filter(Boolean).join(' \u00b7 ')}
        description={project.description}
        phase={project.lifecyclePhase}
        since={phaseSince(history.data, project.lifecyclePhase, today)}
        clientName={project.organisations.find((o) => o.projectRole === 'client')?.organisationName ?? null}
        clientPhase={project.clientPhase ?? null}
        budget={project.budget ?? null}
        projectManager={isPleng ? (members.data?.find((m) => m.role === 'project_manager' && m.status === 'active')?.fullName ?? null) : null}
        start={project.plannedStartDate}
        end={project.plannedEndDate}
        today={today}
        roleLabel={membership ? roleLabel(membership.role) : null}
        {...(mayOpenInspection ? { onNewInspection: () => setOpening(true) } : {})}
        {...(mayChangePhase ? { onChangePhase: () => { setSuggested(undefined); setChangingPhase(true); } } : {})}
      />
      )}


      {opening && (
        <OpenInspectionDialog
          onClose={() => setOpening(false)}
          onConfirm={async (values) => {
            let target = '';
            await save(async () => {
              const visit = await openInspection.mutateAsync({ projectId, ...values });
              target = `/projects/${projectId}/sim/${visit.id}`;
            }, values.startNow === false ? 'Inspection scheduled.' : 'Inspection opened.');
            if (target && values.startNow !== false) router.push(target);
          }}
        />
      )}

      {changingPhase && <ChangePhaseDialog project={project} history={history.data} {...(suggested ? { suggested } : {})} onClose={() => setChangingPhase(false)} />}

      {mayChangePhase && overview.data && (
        <div className="mt-4">
          <PhaseNudge projectId={projectId} nudge={overview.data.phaseNudge} onChange={() => { setSuggested(overview.data?.phaseNudge?.suggestedPhase); setChangingPhase(true); }} />
        </div>
      )}

      <div className="mt-4">
        {isClerk && <h2 className="mb-3">The project at a glance</h2>}
        {overview.isPending ? (
          <LoadingBlock label="Loading overview" />
        ) : overview.isError ? (
          <LoadFailed what="the overview" onRetry={() => void overview.refetch()} />
        ) : (
          <OverviewView projectId={projectId} data={overview.data} glance={isClerk} />
        )}
      </div>

      <h2 className="mt-8 mb-3 text-base font-bold">Organisations</h2>
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {project.organisations.map((organisation) => (
          <li key={organisation.id} className={`rounded-lg border border-l-4 p-4 ${ORG_TINT[organisation.projectRole]}`}>
            <p className="font-bold">{organisation.organisationName}</p>
            <p className="text-sm text-muted-foreground">{ORG_ROLE_LABEL[organisation.projectRole]}</p>
          </li>
        ))}
      </ul>

      {history.data && <div className="mt-4"><PhaseHistory entries={history.data} /></div>}
    </>
  );
}
