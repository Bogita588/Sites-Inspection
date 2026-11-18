'use client';

import { useParams } from 'next/navigation';
import { createContext, useCallback, useContext, type ReactNode } from 'react';

export interface ResolvedProject {
  id: string;
  slug: string;
}

const ProjectRouteContext = createContext<ResolvedProject | null>(null);

/** Gives every screen under a project the project's id and current address, resolved from the address in the browser. */
export function ProjectRouteProvider({ value, children }: { value: ResolvedProject; children: ReactNode }) {
  return <ProjectRouteContext.Provider value={value}>{children}</ProjectRouteContext.Provider>;
}

/**
 * The id of the project the person is in. The address holds the project's NAME (kilimani-primary-school); everything that talks to the
 * server needs the id, so screens ask for it here instead of reading the address themselves.
 */
export function useProjectId(): string {
  const resolved = useContext(ProjectRouteContext);
  const params = useParams<{ projectId?: string }>();
  return resolved?.id ?? params?.projectId ?? '';
}

/**
 * Builds a link inside a project: `path('/sim')` is `/projects/kilimani-primary-school/sim`. Given a project that is not the one open
 * (or when none is resolved), it falls back to the id, which the project's pages turn into the name address.
 */
export function useProjectPath(projectId: string): (rest?: string) => string {
  const resolved = useContext(ProjectRouteContext);
  const segment = resolved && resolved.id === projectId ? resolved.slug : projectId;
  return useCallback((rest = '') => `/projects/${segment}${rest}`, [segment]);
}

/** The address of a project from a list of projects: its name when it has one. */
export const projectHref = (project: { id: string; slug?: string | undefined }, rest = ''): string => `/projects/${project.slug ?? project.id}${rest}`;
