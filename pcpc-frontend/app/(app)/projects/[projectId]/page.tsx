'use client';

import Link from 'next/link';

import { OverviewView } from '@/components/overview/OverviewView';
import { Badge } from '@/components/ui/Badge';
import { LoadFailed } from '@/components/inspection/PageStates';
import { EmptyState } from '@/components/ui/EmptyState';
import { Icon } from '@/components/ui/Icon';
import { LoadingBlock } from '@/components/ui/Spinner';
import { ORG_ROLE_LABEL, PHASE_LABEL, STATUS_LABEL, STATUS_TONE, formatDate, roleLabel } from '@/lib/format';
import { membershipsFor, sectionHref, sectionsFor } from '@/lib/portal';
import { useProject, useProjectOverview } from '@/lib/queries';
import { useSession } from '@/lib/session';
import { useProjectId } from '@/lib/project-route';

export default function ProjectOverviewPage() {
  const projectId = useProjectId();
  const { session } = useSession();
  const { data: project, isPending, isError } = useProject(projectId);
  const overview = useProjectOverview(projectId);

  if (isPending) return <LoadingBlock label="Loading project" />;
  if (isError) {
    return (
      <EmptyState title="Project not available" action={<Link href="/projects" className="pcpc-btn pcpc-btn-secondary">Back to projects</Link>}>
        It may not exist, or you may not have access to it.
      </EmptyState>
    );
  }

  const membership = membershipsFor(session, projectId)[0];
  const sections = sectionsFor(session, projectId).filter((section) => section.key !== 'overview');
  const dates = [project.plannedStartDate && `Starts ${formatDate(project.plannedStartDate)}`, project.plannedEndDate && `Planned finish ${formatDate(project.plannedEndDate)}`].filter(Boolean);

  return (
    <>
      <section className="pcpc-card relative overflow-hidden">
        <div aria-hidden="true" className="bg-blueprint-grid blueprint-fade absolute inset-0 opacity-70 [--grid-major:48px]" />
        <div className="relative p-4 md:p-6">
          <div className="flex flex-wrap items-center gap-2">
            <span className="pcpc-code">{project.reference}</span>
            <Badge tone={STATUS_TONE[project.status]}>{STATUS_LABEL[project.status]}</Badge>
            <Badge tone="brand">{PHASE_LABEL[project.lifecyclePhase]}</Badge>
          </div>
          <h1 className="mt-3 text-xl md:text-3xl">{project.name}</h1>
          {project.locationText && <p className="mt-1 text-muted-foreground">{project.locationText}</p>}
          {project.description && <p className="mt-3 max-w-2xl text-sm">{project.description}</p>}
          <p className="mt-3 text-sm text-muted-foreground">
            {dates.join(' · ')}
            {membership && <>{dates.length > 0 && ' · '}You are: <strong className="text-foreground">{roleLabel(membership.role)}</strong></>}
          </p>
        </div>
      </section>

      <div className="mt-4">
        {overview.isPending ? (
          <LoadingBlock label="Loading overview" />
        ) : overview.isError ? (
          <LoadFailed what="the overview" onRetry={() => void overview.refetch()} />
        ) : (
          <OverviewView projectId={projectId} data={overview.data} />
        )}
      </div>

      <h2 className="pcpc-eyebrow mt-6 mb-3">Work areas</h2>
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {sections.map((section) => {
          const body = (
            <>
              <span className="flex size-10 items-center justify-center rounded-md bg-secondary text-primary"><Icon name={section.icon} /></span>
              <span className="min-w-0">
                <span className="flex items-center gap-2 font-bold">
                  {section.label}
                  {!section.ready && <span className="pcpc-badge">Soon</span>}
                </span>
                <span className="mt-0.5 block text-sm text-muted-foreground">{section.summary}</span>
              </span>
            </>
          );
          return (
            <li key={section.key}>
              {section.ready ? (
                <Link href={sectionHref(projectId, section)} className="pcpc-list-card flex min-h-20 items-center gap-3">{body}</Link>
              ) : (
                <div aria-disabled="true" className="pcpc-list-card flex min-h-20 items-center gap-3 opacity-60">{body}</div>
              )}
            </li>
          );
        })}
      </ul>

      <h2 className="pcpc-eyebrow mt-6 mb-3">Organisations</h2>
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {project.organisations.map((organisation) => (
          <li key={organisation.id} className="pcpc-list-card">
            <p className="font-bold">{organisation.organisationName}</p>
            <p className="text-sm text-muted-foreground">{ORG_ROLE_LABEL[organisation.projectRole]}</p>
          </li>
        ))}
      </ul>
    </>
  );
}
