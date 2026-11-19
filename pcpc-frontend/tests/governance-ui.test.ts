import { describe, expect, it } from 'vitest';

import { buildPersona } from '@/lib/persona';
import { canCreateOrganisation, canCreateProject, canLookUpPeople, hasSystemPermission, isAdmin, isMainConsultant, sectionsFor, systemRoleLabel } from '@/lib/portal';
import type { Membership, Session } from '@/types/api';

const session = (systemRoles: string[], systemPermissions: string[] = [], memberships: Membership[] = []): Session => ({
  user: { userId: 'u', organisationId: 'o', email: 'a@x.test', fullName: 'A Person' },
  access: { systemRoles, systemPermissions, memberships },
});
const membership = (role: string, permissions: string[]): Membership => ({ projectId: 'p', role, organisationRole: 'consultant', permissions });

const MAIN_CONSULTANT_VIEWS = ['project:view', 'site_visit:view', 'sim_page:view', 'instruction:view', 'progress:view', 'document:view', 'meeting:view'];

describe('who counts as an administrator', () => {
  it('is only the ICT administrator, not every system role', () => {
    expect(isAdmin(session(['ict_admin']))).toBe(true);
    expect(isAdmin(session(['main_consultant']))).toBe(false);
    expect(isAdmin(session([]))).toBe(false);
    expect(isAdmin(null)).toBe(false);
  });

  it('knows the main consultant, and labels each system role', () => {
    expect(isMainConsultant(session(['main_consultant']))).toBe(true);
    expect(isMainConsultant(session(['ict_admin']))).toBe(false);
    expect(systemRoleLabel(session(['ict_admin']))).toBe('Administrator');
    expect(systemRoleLabel(session(['main_consultant']))).toBe('Project Lead');
    expect(systemRoleLabel(session([]))).toBe('');
    expect(systemRoleLabel(null)).toBe('');
  });
});

describe('what a project manager may do platform-wide', () => {
  const pm = session([], [], [membership('project_manager', ['project:create', 'user:view', 'project:manage_members'])]);
  const consultant = session([], [], [membership('consultant', ['project:view', 'instruction:issue'])]);

  it('may look people up because their project role grants it, but never create a project through a project role', () => {
    expect(canCreateProject(pm)).toBe(false);
    expect(canLookUpPeople(pm)).toBe(true);
  });

  it('lets the Project Lead create projects, as a platform permission', () => {
    expect(canCreateProject(session(['main_consultant'], ['project:create', 'project:edit']))).toBe(true);
  });

  it('is not given to a role that lacks those permissions', () => {
    expect(canCreateProject(consultant)).toBe(false);
    expect(canLookUpPeople(consultant)).toBe(false);
    expect(canCreateProject(null)).toBe(false);
  });

  it('still works for an administrator, who holds them as system permissions', () => {
    const admin = session(['ict_admin'], ['project:create', 'user:view']);
    expect(canCreateProject(admin)).toBe(true);
    expect(canLookUpPeople(admin)).toBe(true);
  });

  it('keeps "held platform-wide" strict, so only a real system permission passes it', () => {
    expect(hasSystemPermission(pm, 'project:create')).toBe(false);
    expect(hasSystemPermission(session(['ict_admin'], ['project:create']), 'project:create')).toBe(true);
  });
});

describe('the main consultant works through a system role', () => {
  const mc = session(['main_consultant'], MAIN_CONSULTANT_VIEWS);

  it('sees every project section without being a member of any project', () => {
    const keys = sectionsFor(mc, 'any-project').map((section) => section.key);
    expect(keys).toEqual(expect.arrayContaining(['overview', 'site-inspection', 'progress', 'documents', 'team']));
  });

  it('is shown as the main consultant, not as an administrator', () => {
    const persona = buildPersona(mc, undefined);
    expect(persona.roleTitle).toBe('Project Lead');
    expect(persona.portal).toBe('internal');
  });

  it('keeps the administrator\'s title for the administrator, and the project role for project members', () => {
    expect(buildPersona(session(['ict_admin']), undefined).roleTitle).toBe('Administrator');
    expect(buildPersona(session([], [], [membership('clerk_of_works', [])]), 'p').roleTitle).toBe('Clerk of Works');
  });

  it('lets a project manager and an administrator create organisations, and nobody else', () => {
    expect(canCreateOrganisation(session([], [], [membership('project_manager', ['organisation:create'])]))).toBe(true);
    expect(canCreateOrganisation(session(['ict_admin'], ['organisation:create']))).toBe(true);
    expect(canCreateOrganisation(session([], [], [membership('consultant', ['project:view', 'project:create'])]))).toBe(false);
    expect(canCreateOrganisation(null)).toBe(false);
  });
});
