import { describe, expect, it } from 'vitest';

import { canDo, inSection, isAdmin, onScreen, portalForProject, sectionsFor } from '@/lib/portal';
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

const keysFor = (permissions: string[]) => sectionsFor(session([member({ permissions })]), 'A').map((section) => section.key);
const childKeys = (permissions: string[], section: string) => sectionsFor(session([member({ permissions })]), 'A').find((entry) => entry.key === section)?.children?.map((child) => child.key);

describe('sectionsFor', () => {
  it('lists the menu in the order you asked for: Overview, Site inspection, Progress, Reports, Docs, Team', () => {
    expect(keysFor([...ALL, 'progress:view'])).toEqual(['overview', 'site-inspection', 'progress', 'reports', 'documents', 'team']);
  });

  it('has no Meetings, SIM, Observations or Instructions of their own: they are screens inside Site inspection', () => {
    const keys = keysFor([...ALL, 'progress:view']);
    for (const gone of ['meetings', 'sim', 'observations', 'instructions', 'site-visits', 'defects']) expect(keys, gone).not.toContain(gone);
  });

  it('puts the SIMs, Observations and Instructions inside Site inspection', () => {
    expect(childKeys(ALL, 'site-inspection')).toEqual(['sim', 'observations', 'instructions']);
  });

  it('puts working through instructions, and the field reports, inside Progress', () => {
    expect(childKeys([...ALL, 'progress:view'], 'progress')).toEqual(['progress-instructions', 'progress-reports']);
  });

  it('shows each person only the screens they may open', () => {
    expect(childKeys(['project:view', 'instruction:view'], 'site-inspection')).toEqual(['instructions']);
    expect(childKeys(['project:view', 'sim_page:view', 'site_visit:view'], 'site-inspection')).toEqual(['sim', 'observations']);
    expect(childKeys(['project:view', 'progress:view'], 'progress')).toEqual(['progress-reports']);
  });

  it('hides a section the person has no permission for', () => {
    expect(keysFor(['project:view'])).toEqual(['overview', 'team']);
    expect(keysFor(['project:view', 'document:view'])).toEqual(['overview', 'documents', 'team']);
  });

  it('shows Site inspection to anyone who may see any of its screens', () => {
    for (const permission of ['sim_page:view', 'site_visit:view', 'instruction:view']) expect(keysFor(['project:view', permission]), permission).toContain('site-inspection');
  });

  it('puts Overview, Site inspection, Progress and Docs on the phone tab bar, and leaves Reports and Team for More', () => {
    const tabs = sectionsFor(session([member({ permissions: [...ALL, 'progress:view'] })]), 'A').filter((section) => section.tab).map((section) => section.key);
    expect(tabs).toEqual(['overview', 'site-inspection', 'progress', 'documents']);
  });
});

describe('which section and screen a path belongs to', () => {
  const sections = sectionsFor(session([member({ permissions: [...ALL, 'progress:view'] })]), 'A');
  const section = (key: string) => sections.find((entry) => entry.key === key)!;

  it('keeps the person in Site inspection on any of its screens, including one inspection\'s page', () => {
    for (const path of ['/sim', '/sim/abc', '/observations', '/instructions']) expect(inSection(section('site-inspection'), path), path).toBe(true);
    for (const path of ['', '/progress', '/documents', '/team', '/reports']) expect(inSection(section('site-inspection'), path), path).toBe(false);
  });

  it('keeps the person in Progress on its screens and on a field report', () => {
    for (const path of ['/progress', '/progress/instructions', '/progress/report-1']) expect(inSection(section('progress'), path), path).toBe(true);
    expect(inSection(section('progress'), '/instructions')).toBe(false);
  });

  it('is the Overview only on the overview itself', () => {
    expect(inSection(section('overview'), '')).toBe(true);
    expect(inSection(section('overview'), '/sim')).toBe(false);
  });

  it('does not let Field reports claim the instructions screen of Progress', () => {
    const [instructions, reports] = section('progress').children!;
    expect(onScreen(instructions!, '/progress/instructions')).toBe(true);
    expect(onScreen(reports!, '/progress/instructions')).toBe(false);
    expect(onScreen(reports!, '/progress')).toBe(true);
    expect(onScreen(reports!, '/progress/report-1')).toBe(true);
  });
});
