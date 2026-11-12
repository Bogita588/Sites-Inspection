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

/** A permission held platform-wide, not just on one project. */
export function hasSystemPermission(session: Session | null, permission: string): boolean {
  return Boolean(session && session.access.systemPermissions.includes(permission));
}

/**
 * A few permissions are not about one project, but a project ROLE can still grant them: a project manager creates new
 * projects and looks people up to add them. The server grants them when any project role carries them; this mirrors it.
 */
function heldAnywhere(session: Session | null, permission: string): boolean {
  if (!session) return false;
  return hasSystemPermission(session, permission) || session.access.memberships.some((membership) => membership.permissions.includes(permission));
}

export const canCreateProject = (session: Session | null): boolean => heldAnywhere(session, 'project:create');
export const canLookUpPeople = (session: Session | null): boolean => heldAnywhere(session, 'user:view');
/** A project manager adds clients, contractors and others while setting up a project; so does an administrator. */
export const canCreateOrganisation = (session: Session | null): boolean => heldAnywhere(session, 'organisation:create');

/** The platform administrator (people, organisations, settings). NOT every system role: the main consultant is not one. */
export function isAdmin(session: Session | null): boolean {
  return Boolean(session && session.access.systemRoles.includes('ict_admin'));
}

/** Sees every project and may approve and close, but has no administration. */
export function isMainConsultant(session: Session | null): boolean {
  return Boolean(session && session.access.systemRoles.includes('main_consultant'));
}

/** What to call someone who works through a system role instead of a project role. Empty when they have neither. */
export function systemRoleLabel(session: Session | null): string {
  if (isAdmin(session)) return 'Administrator';
  if (isMainConsultant(session)) return 'Main Consultant';
  return '';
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
  { key: 'sim', label: 'SIM', icon: 'clipboard', path: '/sim', permission: 'sim_page:view', ready: true, tab: true, summary: 'The Site Instruction Manual: one page for every visit, where site data goes in.' },
  { key: 'site-visits', label: 'Site visits', icon: 'pin', path: '/site-visits', permission: 'site_visit:view', ready: true, tab: true, summary: 'Request visits. The project manager opens them.' },
  { key: 'observations', label: 'Observations', icon: 'eye', path: '/observations', permission: 'site_visit:view', ready: true, summary: 'Findings recorded on site. New ones are written on a SIM page.' },
  { key: 'instructions', label: 'Instructions', icon: 'clipboard', path: '/instructions', permission: 'instruction:view', ready: true, tab: true, summary: 'Issue, acknowledge and verify instructions.' },
  { key: 'defects', label: 'Defects', icon: 'alert', path: '/defects', permission: 'defect:view', ready: true, tab: true, summary: 'Track defects through to verified closure.' },
  { key: 'progress', label: 'Progress', icon: 'chart', path: '/progress', permission: 'progress:view', ready: true, summary: 'Field reports, how far along the work is, and time.' },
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
