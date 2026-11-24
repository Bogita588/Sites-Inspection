'use client';

import { useState, type ReactNode } from 'react';

import { ProjectCard } from '@/components/home/ProjectCard';
import { EmptyState } from '@/components/ui/EmptyState';
import { Icon } from '@/components/ui/Icon';
import { LoadingBlock } from '@/components/ui/Spinner';
import type { ApiOverviewProject, Project } from '@/types/api';

interface Props {
  projects: Project[] | undefined;
  loading: boolean;
  failed: boolean;
  onRetry: () => void;
  counts: ApiOverviewProject[];
  /** The person's role on a project, in words. */
  roleOn: (project: Project) => string;
  /** Shown only to those who may start a project. */
  onNewProject?: () => void;
  /** Shown only to those who may open an inspection somewhere. */
  onNewInspection?: () => void;
  /** More cards for the same panel (the panel is a place for cards, not only projects). */
  children?: ReactNode;
}

/**
 * The big panel of the first page: a scrolling area of project cards. It takes most of the screen. "Show details" gives each card more
 * (location, status, role, dates), and the two buttons start a project or open an inspection without leaving the page.
 */
export function ProjectsPanel({ projects, loading, failed, onRetry, counts, roleOn, onNewProject, onNewInspection, children }: Props) {
  const [expanded, setExpanded] = useState(false);
  const [query, setQuery] = useState('');

  const shown = (projects ?? []).filter((project) => {
    const needle = query.trim().toLowerCase();
    return !needle || [project.name, project.reference, project.locationText ?? ''].some((text) => text.toLowerCase().includes(needle));
  });

  return (
    <section aria-label="Projects" className="pcpc-card flex flex-col overflow-hidden border-t-4 border-t-primary">
      <div className="flex flex-wrap items-center gap-2 border-b border-border bg-secondary p-3 md:p-4">
        <h2 className="mr-1 text-xl font-bold">
          Projects{projects ? <span className="ml-2 rounded-full bg-card px-2.5 py-0.5 text-sm font-semibold text-muted-foreground">{projects.length}</span> : null}
        </h2>
        <label className="relative min-w-44 flex-1 sm:max-w-64">
          <span className="sr-only">Search projects</span>
          <input type="search" enterKeyHint="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search projects" className="pcpc-input h-11 text-sm" />
        </label>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <button type="button" aria-pressed={expanded} onClick={() => setExpanded((value) => !value)} className="pcpc-btn pcpc-btn-secondary min-h-11 text-sm">
            {expanded ? 'Show less' : 'Show details'}
          </button>
          {onNewInspection && (
            <button type="button" onClick={onNewInspection} className="pcpc-btn pcpc-btn-secondary min-h-11">
              <Icon name="clipboard" className="size-4" />
              New site inspection
            </button>
          )}
          {onNewProject && (
            <button type="button" onClick={onNewProject} className="pcpc-btn pcpc-btn-primary min-h-11">
              <Icon name="plus" className="size-4" />
              New project
            </button>
          )}
        </div>
      </div>

      {projects && projects.length > 0 && (
        <p role="status" aria-live="polite" className="border-b border-border px-3 py-2 text-sm text-muted-foreground md:px-4">
          {query.trim() ? `Showing ${shown.length} of ${projects.length} projects` : `${projects.length} ${projects.length === 1 ? 'project' : 'projects'}`}
        </p>
      )}

      <div
        role="region"
        aria-label="Project cards"
        tabIndex={0}
        // On a phone the cards flow with the page, so there is one scroll, not a small window inside the page. The list scrolls on its own from a laptop up.
        className={`p-3 md:p-4 lg:min-h-[38dvh] lg:overflow-y-auto ${expanded ? 'lg:max-h-[72dvh]' : 'lg:max-h-[54dvh]'}`}
      >
        {loading ? (
          <LoadingBlock label="Loading projects" />
        ) : failed ? (
          <EmptyState title="Could not load projects" action={<button type="button" className="pcpc-btn pcpc-btn-secondary" onClick={onRetry}>Try again</button>}>
            Check your connection and try again.
          </EmptyState>
        ) : (projects ?? []).length === 0 ? (
          <EmptyState title="No projects yet">{onNewProject ? 'Start the first one with New project.' : 'You have not been added to a project. Ask an administrator to add you.'}</EmptyState>
        ) : shown.length === 0 ? (
          <p className="py-10 text-center text-sm text-muted-foreground">{`No project matches \u201c${query.trim()}\u201d.`}</p>
        ) : (
          <ul className={`grid gap-3 ${expanded ? 'sm:grid-cols-2 xl:grid-cols-3' : 'sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4'}`}>
            {shown.map((project) => (
              <ProjectCard key={project.id} project={project} expanded={expanded} role={roleOn(project)} counts={counts.find((entry) => entry.projectId === project.id)} />
            ))}
            {children}
          </ul>
        )}
      </div>
    </section>
  );
}
