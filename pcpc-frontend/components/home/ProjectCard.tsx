import Link from 'next/link';

import { Badge } from '@/components/ui/Badge';
import { Icon } from '@/components/ui/Icon';
import { PHASE_LABEL, formatDate } from '@/lib/format';
import { PHASE_DOT, PHASE_STRIPE } from '@/lib/phase-colours';
import { projectHref } from '@/lib/project-route';
import type { ApiOverviewProject, Project } from '@/types/api';

/**
 * One project on the first page. Compact: its name, reference and phase, with a flag for what is open or waiting on the person.
 * Expanded: also where it is, its status, the person's role on it, and its planned dates.
 */
export function ProjectCard({ project, expanded, role, counts }: { project: Project; expanded: boolean; role: string; counts?: ApiOverviewProject }) {
  const open = counts?.openInspections ?? 0;
  const waiting = counts?.awaitingYou ?? 0;
  return (
    <li>
      <Link
        href={projectHref(project)}
        className={`pcpc-card block h-full border-l-4 p-4 transition-shadow hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 ${PHASE_STRIPE[project.lifecyclePhase]}`}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h3 className="line-clamp-2 text-base font-bold">{project.name}</h3>
            <p className="mt-1.5 flex flex-wrap items-center gap-2 text-sm">
              <span className="pcpc-code">{project.reference}</span>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-secondary px-2.5 py-0.5 text-xs font-bold">
                <span aria-hidden="true" className={`size-2 rounded-full ${PHASE_DOT[project.lifecyclePhase]}`} />
                {PHASE_LABEL[project.lifecyclePhase]}
              </span>
            </p>
          </div>
        </div>

        {(open > 0 || waiting > 0) && (
          <p className="mt-3 flex flex-wrap gap-1.5">
            {open > 0 && <Badge tone="success">{`${open} open ${open === 1 ? 'inspection' : 'inspections'}`}</Badge>}
            {waiting > 0 && <Badge tone="warning">{`${waiting} waiting on you`}</Badge>}
          </p>
        )}

        {expanded && (
          <dl className="mt-3 space-y-1.5 border-t border-border pt-3 text-sm">
            <div className="flex items-center gap-2">
              <dt className="sr-only">Location</dt>
              <Icon name="map-pin" className="size-4 shrink-0 text-muted-foreground" />
              <dd className="truncate">{project.locationText ?? 'No location given'}</dd>
            </div>
            <div className="flex items-center gap-2">
              <dt className="sr-only">Your role</dt>
              <Icon name="user-check" className="size-4 shrink-0 text-muted-foreground" />
              <dd className="truncate">{role || 'Not on this project'}</dd>
            </div>
            <div className="flex items-center gap-2">
              <dt className="sr-only">Planned dates</dt>
              <Icon name="calendar" className="size-4 shrink-0 text-muted-foreground" />
              <dd className="truncate">
                {project.plannedStartDate || project.plannedEndDate ? `${project.plannedStartDate ? formatDate(project.plannedStartDate) : '?'} \u2013 ${project.plannedEndDate ? formatDate(project.plannedEndDate) : '?'}` : 'No dates set'}
              </dd>
            </div>
          </dl>
        )}
      </Link>
    </li>
  );
}
