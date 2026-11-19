import { describe, expect, it } from 'vitest';
import {
  evaluateAccess,
  type AccessProfile,
  type MembershipAccess,
} from '../../src/features/authorization/authorization.policy.js';

const set = (...keys: string[]) => new Set(keys);

function member(over: Partial<MembershipAccess> & { permissions: ReadonlySet<string> }): MembershipAccess {
  return { projectId: 'A', roleKey: 'consultant', orgRole: 'consultant', ...over };
}

function profile(over: Partial<AccessProfile> = {}): AccessProfile {
  return { systemRoleKeys: [], systemPermissions: set(), memberships: [], ...over };
}

describe('evaluateAccess', () => {
  it('denies everything for a user with no roles', () => {
    expect(evaluateAccess(profile(), 'project:view', { projectId: 'A' })).toBe(false);
  });

  it('grants a project permission only on the project the user belongs to', () => {
    const p = profile({ memberships: [member({ permissions: set('instruction:issue') })] });
    expect(evaluateAccess(p, 'instruction:issue', { projectId: 'A' })).toBe(true);
    expect(evaluateAccess(p, 'instruction:issue', { projectId: 'B' })).toBe(false);
  });

  it('denies a project permission when no project is given', () => {
    const p = profile({ memberships: [member({ permissions: set('instruction:issue') })] });
    expect(evaluateAccess(p, 'instruction:issue')).toBe(false);
  });

  it('does not grant permissions the role lacks', () => {
    const p = profile({ memberships: [member({ permissions: set('instruction:view') })] });
    expect(evaluateAccess(p, 'instruction:issue', { projectId: 'A' })).toBe(false);
  });

  it('lets a system role grant its own permissions without project membership', () => {
    const p = profile({ systemPermissions: set('user:manage') });
    expect(evaluateAccess(p, 'user:manage')).toBe(true);
    expect(evaluateAccess(p, 'instruction:issue', { projectId: 'A' })).toBe(false);
  });

  it('hides internal records from contractors and clients, shows them to consultants', () => {
    const view = set('instruction:view');
    const contractor = profile({ memberships: [member({ orgRole: 'contractor', permissions: view })] });
    const client = profile({ memberships: [member({ orgRole: 'client', permissions: view })] });
    const consultant = profile({ memberships: [member({ orgRole: 'consultant', permissions: view })] });

    expect(evaluateAccess(contractor, 'instruction:view', { projectId: 'A', visibility: 'internal' })).toBe(false);
    expect(evaluateAccess(contractor, 'instruction:view', { projectId: 'A', visibility: 'contractor' })).toBe(true);
    expect(evaluateAccess(client, 'instruction:view', { projectId: 'A', visibility: 'internal' })).toBe(false);
    expect(evaluateAccess(client, 'instruction:view', { projectId: 'A', visibility: 'client' })).toBe(true);
    expect(evaluateAccess(consultant, 'instruction:view', { projectId: 'A', visibility: 'internal' })).toBe(true);
  });

  it('combines permissions across separate memberships on the same project', () => {
    const p = profile({
      memberships: [
        member({ roleKey: 'consultant', permissions: set('instruction:issue') }),
        member({ roleKey: 'project_manager', permissions: set('project:edit') }),
      ],
    });
    expect(evaluateAccess(p, 'instruction:issue', { projectId: 'A' })).toBe(true);
    expect(evaluateAccess(p, 'project:edit', { projectId: 'A' })).toBe(true);
  });

  describe('permissions a project role may grant without naming a project', () => {
    it('lets a project manager look people up, but never create a project, and nothing else project-wide', () => {
      const p = profile({ memberships: [member({ roleKey: 'project_manager', permissions: set('project:create', 'user:view', 'project:view', 'instruction:issue') })] });
      // Even a role carrying the permission cannot use it through a project: creating a project comes only from a platform role.
      expect(evaluateAccess(p, 'project:create')).toBe(false);
      expect(evaluateAccess(p, 'user:view')).toBe(true);
      // These stay project-scoped: no project given means no access.
      expect(evaluateAccess(p, 'project:view')).toBe(false);
      expect(evaluateAccess(p, 'instruction:issue')).toBe(false);
      expect(evaluateAccess(p, 'user:manage')).toBe(false);
    });

    it('does not give them to a role whose permissions lack them', () => {
      const p = profile({ memberships: [member({ permissions: set('project:view', 'instruction:issue') })] });
      expect(evaluateAccess(p, 'project:create')).toBe(false);
      expect(evaluateAccess(p, 'user:view')).toBe(false);
    });

    it('gives nothing to a person with no active membership', () => {
      expect(evaluateAccess(profile(), 'project:create')).toBe(false);
    });
  });

  it('lets a system permission apply to records of every visibility on every project', () => {
    const p = profile({ systemRoleKeys: ['main_consultant'], systemPermissions: set('progress:view', 'site_visit:approve') });
    for (const visibility of ['internal', 'contractor', 'client'] as const) {
      expect(evaluateAccess(p, 'progress:view', { projectId: 'ANY', visibility })).toBe(true);
    }
    expect(evaluateAccess(p, 'site_visit:approve', { projectId: 'OTHER' })).toBe(true);
    expect(evaluateAccess(p, 'instruction:issue', { projectId: 'ANY' })).toBe(false);
  });
});
