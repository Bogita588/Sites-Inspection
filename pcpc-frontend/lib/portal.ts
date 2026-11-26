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
  | 'briefcase' | 'camera' | 'clock' | 'filter' | 'plus' | 'map-pin' | 'user-check' | 'user-x' | 'moon' | 'chevron' | 'bell' | 'menu';

export function membershipsFor(session: Session | null, projectId: string | undefined): Membership[] {
  if (!session || !projectId) return [];
  return session.access.memberships.filter((membership) => membership.projectId === projectId);
}

/**
 * The discipline a new observation or instruction starts with: the one the person carries on this project, else their own. Only a
 * discipline that is still in the list counts. Empty when there is none, and the person chooses.
 */
export function defaultDisciplineId(session: Session | null, projectId: string | undefined, disciplines: { id: string }[]): string {
  if (!session) return '';
  const known = (id: string | null | undefined): id is string => !!id && disciplines.some((discipline) => discipline.id === id);
  const onProject = membershipsFor(session, projectId).map((membership) => membership.disciplineId).find(known);
  if (onProject) return onProject;
  return known(session.user.primaryDisciplineId) ? session.user.primaryDisciplineId : '';
}

/** consultant > contractor > client when someone holds several roles on one project. */
export function portalForProject(session: Session | null, projectId: string | undefined): Portal {
  const memberships = membershipsFor(session, projectId);
  if (memberships.some((m) => m.organisationRole === 'consultant')) return 'internal';
  if (memberships.some((m) => m.organisationRole === 'contractor')) return 'contractor';
  // A beneficiary is on the client's side of the record, so it has the client's portal.
  if (memberships.some((m) => m.organisationRole === 'client' || m.organisationRole === 'beneficiary')) return 'client';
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

/** Only the ICT administrator and the Project Lead create projects: a platform permission, never one a project role gives. */
export const canCreateProject = (session: Session | null): boolean => hasSystemPermission(session, 'project:create');
export const canLookUpPeople = (session: Session | null): boolean => heldAnywhere(session, 'user:view');
/** The management view across projects: the main consultant, and a project manager (for their own projects). */
export const canViewOversight = (session: Session | null): boolean => heldAnywhere(session, 'oversight:view');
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
  if (isMainConsultant(session)) return 'Project Lead';
  return '';
}

/** A screen inside a section, shown under it in the menu while the section is open. */
export interface SubSectionDef {
  key: string;
  label: string;
  /** Path under `/projects/:id`. */
  path: string;
  /** Permission needed to see it. Omitted means every member of the section sees it. */
  permission?: string;
  /** Paths under the project that must NOT count as this screen (a longer path belongs to a sibling). */
  except?: string[];
  /** Other paths under the project that count as this screen (the entries it opens). */
  alsoOn?: string[];
}

export interface SectionDef {
  key: string;
  label: string;
  icon: IconName;
  /** Path under `/projects/:id`. Empty for the overview. */
  path: string;
  /** Permission needed to see the section. Omitted means every member sees it. */
  permission?: string;
  /** Any one of these is enough to see the section (instead of a single permission). */
  anyOf?: string[];
  /** Paths under the project that make this the section the person is in. Defaults to its own path. */
  matches?: string[];
  /** The screens inside it. */
  children?: SubSectionDef[];
  /** The page exists. Others show as "Soon" instead of a dead link. */
  ready: boolean;
  /** Eligible for the phone bottom bar (the first four allowed items are shown). */
  tab?: boolean;
  summary: string;
}

/**
 * Order matters: it is the order of the menu and of the phone bottom bar.
 *
 *   Site Instruction Book   where the consultants write: the inspections, and the observations, instructions and suggestions in them
 *   Progress          where the work is acted on: the contractor and the clerk of works work through instructions, the project
 *                     manager verifies and closes them, and the progress figures and extensions of time sit beside them
 *   Reports           the field reports: requested by the project manager, written by the contractor and the clerk of works
 */
export const PROJECT_SECTIONS: SectionDef[] = [
  { key: 'overview', label: 'Overview', icon: 'home', path: '', ready: true, tab: true, summary: 'Project details and your role.' },
  {
    key: 'site-inspection',
    label: 'Site Instruction Book',
    icon: 'clipboard',
    path: '/sim',
    anyOf: ['sim_page:view', 'site_visit:view', 'instruction:view', 'suggestion:view'],
    matches: ['/sim'],
    ready: true,
    tab: true,
    // On site the team writes on an inspection; off site it follows up what the inspections produced.
    children: [
      { key: 'inspections', label: 'Inspections', path: '/sim', permission: 'sim_page:view', except: ['/sim/follow-up', '/sim/observations', '/sim/instructions', '/sim/suggestions'] },
      { key: 'follow-up', label: 'Follow-up', path: '/sim/follow-up', permission: 'site_visit:view', alsoOn: ['/sim/observations', '/sim/instructions', '/sim/suggestions'] },
    ],
    summary: 'Every inspection\'s sheet, and the observations, instructions and suggestions written in them.',
  },
  {
    key: 'progress',
    label: 'Progress',
    icon: 'chart',
    path: '/progress',
    permission: 'progress:view',
    matches: ['/progress'],
    ready: true,
    tab: true,
    summary: 'How far along the work is, and time.',
  },
  { key: 'reports', label: 'Reports', icon: 'list', path: '/reports', permission: 'progress:view', ready: true, summary: 'Field reports: what was asked for, what was sent, and where each stands.' },
  { key: 'documents', label: 'Docs', icon: 'file', path: '/documents', permission: 'document:view', ready: true, tab: true, summary: 'Drawings, specifications and files, with revisions.' },
  { key: 'team', label: 'Team', icon: 'users', path: '/team', permission: 'project:view', ready: true, summary: 'People and organisations on this project.' },
];

export function sectionHref(projectId: string, section: SectionDef): string {
  return `/projects/${projectId}${section.path}`;
}

/** The sections this user is allowed to see on a project, each with only the screens they may open. */
export function sectionsFor(session: Session | null, projectId: string): SectionDef[] {
  const allowed = (permission?: string) => !permission || canDo(session, permission, projectId);
  return PROJECT_SECTIONS.filter((section) => (section.anyOf ? section.anyOf.some((permission) => canDo(session, permission, projectId)) : allowed(section.permission))).map((section) =>
    section.children ? { ...section, children: section.children.filter((child) => allowed(child.permission)) } : section,
  );
}

/** Is this path (under the project) inside the section? */
export function inSection(section: SectionDef, pathUnderProject: string): boolean {
  if (section.path === '' && !section.matches) return pathUnderProject === '';
  const roots = section.matches ?? [section.path];
  return roots.some((root) => pathUnderProject === root || pathUnderProject.startsWith(`${root}/`));
}

/** Is this path (under the project) the screen? A screen does not claim paths that belong to a sibling. */
export function onScreen(child: SubSectionDef, pathUnderProject: string): boolean {
  if (child.alsoOn?.some((other) => pathUnderProject === other || pathUnderProject.startsWith(`${other}/`))) return true;
  if (child.except?.some((other) => pathUnderProject === other || pathUnderProject.startsWith(`${other}/`))) return false;
  return pathUnderProject === child.path || pathUnderProject.startsWith(`${child.path}/`);
}
