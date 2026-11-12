import { describe, expect, it } from 'vitest';

import { canDo, isAdmin, portalForProject, sectionsFor } from '@/lib/portal';
import type { Membership, Session } from '@/types/api';

const ALL = ['project:view', 'site_visit:view', 'instruction:view', 'document:view', 'meeting:view', 'sim_page:view'];
const member = (over: Partial<Membership>): Membership => ({ projectId: 'A', role: 'consultant', organisationRole: 'consultant', permissions: ALL, ...over });
const session = (memberships: Membership[], systemRoles: string[] = [], systemPermissions: string[] = []): Session => ({
  user: { userId: 'u1', organisationId: 'o1', email: 'a@b.test', fullName: 'Test User' },
  access: { systemRoles, systemPermissions, memberships },
});

describe('portalForProject', () => {
  it('picks the look from the organisation role on that project', () => {
    expect(portalForProject(session([member({ organisationRole: 'consultant' })]), 'A')).toBe('internal');
    expect(portalForProject(session([member({ organisationRole: 'contractor' })]), 'A')).toBe('contractor');
    expect(portalForProject(session([member({ organisationRole: 'client' })]), 'A')).toBe('client');
  });

  it('uses the role on the project being viewed, not on another one', () => {
    const s = session([member({ projectId: 'A', organisationRole: 'contractor' }), member({ projectId: 'B', organisationRole: 'client' })]);
    expect(portalForProject(s, 'A')).toBe('contractor');
    expect(portalForProject(s, 'B')).toBe('client');
  });

  it('prefers consultant when someone holds several roles on one project', () => {
    const s = session([member({ organisationRole: 'client' }), member({ organisationRole: 'consultant' })]);
    expect(portalForProject(s, 'A')).toBe('internal');
  });

  it('falls back to the internal look for administrators and signed-out users', () => {
    expect(portalForProject(session([], ['ict_admin']), 'A')).toBe('internal');
    expect(portalForProject(null, undefined)).toBe('internal');
  });
});

describe('canDo', () => {
  it('checks the permissions of the right project', () => {
    const s = session([member({ projectId: 'A', permissions: ['instruction:issue'] })]);
    expect(canDo(s, 'instruction:issue', 'A')).toBe(true);
    expect(canDo(s, 'instruction:issue', 'B')).toBe(false);
    expect(canDo(s, 'instruction:issue')).toBe(false);
  });

  it('honours system permissions everywhere', () => {
    const s = session([], ['ict_admin'], ['user:manage']);
    expect(canDo(s, 'user:manage')).toBe(true);
    expect(canDo(s, 'user:manage', 'A')).toBe(true);
    expect(isAdmin(s)).toBe(true);
    expect(canDo(null, 'user:manage')).toBe(false);
  });
});

describe('sectionsFor', () => {
  it('shows every section to a member who can see everything', () => {
    const keys = sectionsFor(session([member({})]), 'A').map((section) => section.key);
    expect(keys).toEqual(['overview', 'sim', 'observations', 'instructions', 'documents', 'meetings', 'team']);
  });

  it('hides sections the person has no permission for', () => {
    const keys = sectionsFor(session([member({ permissions: ['project:view', 'instruction:view'] })]), 'A').map((section) => section.key);
    expect(keys).toEqual(['overview', 'instructions', 'team']);
  });

  it('puts the four daily-work screens on the phone tab bar, in the order work happens: the SIM, observations, instructions, progress', () => {
    const tabs = sectionsFor(session([member({ permissions: [...ALL, 'progress:view'] })]), 'A').filter((section) => section.tab).map((section) => section.key);
    expect(tabs).toEqual(['sim', 'observations', 'instructions', 'progress']);
  });

  it('has no Site visits or Defects section: inspections are opened and closed on the SIM, and defects are instructions', () => {
    const keys = sectionsFor(session([member({ permissions: [...ALL, 'progress:view', 'defect:view'] })]), 'A').map((section) => section.key);
    expect(keys).not.toContain('site-visits');
    expect(keys).not.toContain('defects');
  });

  it('gives everyone who may read the SIM its own section, right after the overview', () => {
    const keys = sectionsFor(session([member({ permissions: ['project:view', 'sim_page:view'] })]), 'A').map((section) => section.key);
    expect(keys).toEqual(['overview', 'sim', 'team']);
    const without = sectionsFor(session([member({ permissions: ['project:view'] })]), 'A').map((section) => section.key);
    expect(without).not.toContain('sim');
  });

  it('gives everyone who may view progress a Progress section, after the instructions', () => {
    const keys = sectionsFor(session([member({ permissions: ['project:view', 'instruction:view', 'progress:view'] })]), 'A').map((section) => section.key);
    expect(keys).toEqual(['overview', 'instructions', 'progress', 'team']);
    const without = sectionsFor(session([member({ permissions: ['project:view'] })]), 'A').map((section) => section.key);
    expect(without).not.toContain('progress');
  });
});
