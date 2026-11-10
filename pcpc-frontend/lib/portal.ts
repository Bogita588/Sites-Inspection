/**
 * lib/portal.ts
 *
 * The backend has no fixed "portal" per user: access comes from the person's role on each
 * project. The three PCPC looks (internal / contractor / client) are therefore worked out
 * per project from the organisation role. Everything here is a UI hint only; the backend
 * enforces every permission.
 */

import type { Membership, Session } from '@/types/api';

export type Portal = 'internal' | 'contractor' | 'client';
export type IconName =
  | 'home' | 'folder' | 'pin' | 'clipboard' | 'alert' | 'chart' | 'file' | 'list' | 'calendar'
  | 'settings' | 'check' | 'logout' | 'users' | 'eye' | 'more' | 'back' | 'close'
  | 'briefcase' | 'camera' | 'clock' | 'filter' | 'plus' | 'map-pin' | 'user-check' | 'user-x';

export function membershipsFor(session: Session | null, projectId: string | undefined): Membership[] {
  if (!session || !projectId) return [];
  return session.access.memberships.filter((membership) => membership.projectId === projectId);
}

/** consultant > contractor > client when someone holds several roles on one project. */
export function portalForProject(session: Session | null, projectId: string | undefined): Portal {
  const memberships = membershipsFor(session, projectId);
  if (memberships.some((m) => m.organisationRole === 'consultant')) return 'internal';
  if (memberships.some((m) => m.organisationRole === 'contractor')) return 'contractor';
  if (memberships.some((m) => m.organisationRole === 'client')) return 'client';
  return 'internal';
}

/** Does the user hold this permission, globally or on the given project? */
export function canDo(session: Session | null, permission: string, projectId?: string): boolean {
  if (!session) return false;
  if (session.access.systemPermissions.includes(permission)) return true;
  return membershipsFor(session, projectId).some((membership) => membership.permissions.includes(permission));
}

/**
 * A permission held platform-wide, not just on one project. Listing people and organisations
 * needs this (a project manager holds 'user:view' on their project, but the server only lets a
 * platform administrator list everyone).
 */
export function hasSystemPermission(session: Session | null, permission: string): boolean {
  return Boolean(session && session.access.systemPermissions.includes(permission));
}

export function isAdmin(session: Session | null): boolean {
  return Boolean(session && session.access.systemRoles.length > 0);
}

export interface SectionDef {
  key: string;
  label: string;
  icon: IconName;
  /** Path under `/projects/:id`. Empty for the overview. */
  path: string;
  /** Permission needed to see the section. Omitted means every member sees it. */
  permission?: string;
  /** The page exists. Others show as "Soon" instead of a dead link. */
  ready: boolean;
  /** Eligible for the phone bottom bar (the first four allowed items are shown). */
  tab?: boolean;
  summary: string;
}

/** Order matters: it is the order of the menu and of the phone bottom bar. */
export const PROJECT_SECTIONS: SectionDef[] = [
  { key: 'overview', label: 'Overview', icon: 'home', path: '', ready: true, summary: 'Project details and your role.' },
  { key: 'site-visits', label: 'Site visits', icon: 'pin', path: '/site-visits', permission: 'site_visit:view', ready: true, tab: true, summary: 'Request, approve and record visits.' },
  { key: 'observations', label: 'Observations', icon: 'eye', path: '/observations', permission: 'site_visit:view', ready: true, tab: true, summary: 'Findings recorded on site.' },
  { key: 'instructions', label: 'Instructions', icon: 'clipboard', path: '/instructions', permission: 'instruction:view', ready: true, tab: true, summary: 'Issue, acknowledge and verify instructions.' },
  { key: 'defects', label: 'Defects', icon: 'alert', path: '/defects', permission: 'defect:view', ready: true, tab: true, summary: 'Track defects through to verified closure.' },
  { key: 'documents', label: 'Documents', icon: 'file', path: '/documents', permission: 'document:view', ready: true, summary: 'Drawings and specifications, with revisions.' },
  { key: 'meetings', label: 'Meetings', icon: 'calendar', path: '/meetings', permission: 'meeting:view', ready: false, summary: 'Minutes, decisions and actions.' },
  { key: 'team', label: 'Team', icon: 'users', path: '/team', permission: 'project:view', ready: true, summary: 'People and organisations on this project.' },
];

export function sectionHref(projectId: string, section: SectionDef): string {
  return `/projects/${projectId}${section.path}`;
}

/** The sections this user is allowed to see on a project. */
export function sectionsFor(session: Session | null, projectId: string): SectionDef[] {
  return PROJECT_SECTIONS.filter((section) => !section.permission || canDo(session, section.permission, projectId));
}
