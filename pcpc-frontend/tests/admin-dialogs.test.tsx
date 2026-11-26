import { describe, expect, it } from 'vitest';

import { defaultDisciplineId, hasSystemPermission } from '@/lib/portal';
import type { Session } from '@/types/api';

describe('hasSystemPermission', () => {
  const session = (systemPermissions: string[], memberPerms: string[] = []): Session => ({
    user: { userId: 'u', organisationId: 'o', email: 'a@x.test', fullName: 'A' },
    access: { systemRoles: [], systemPermissions, memberships: [{ projectId: 'p', role: 'project_manager', organisationRole: 'consultant', permissions: memberPerms }] },
  });
  it('is true only for platform-wide permissions, never for ones held on a single project', () => {
    expect(hasSystemPermission(session(['user:view']), 'user:view')).toBe(true);
    expect(hasSystemPermission(session([], ['user:view']), 'user:view')).toBe(false);
    expect(hasSystemPermission(null, 'user:view')).toBe(false);
  });
});

describe('discipline defaults', () => {
  const session = (primary: string | null, memberDiscipline: string | null): Session => ({
    user: { userId: 'u', organisationId: 'o', email: 'a@x.test', fullName: 'A', primaryDisciplineId: primary },
    access: { systemRoles: [], systemPermissions: [], memberships: [{ projectId: 'p', role: 'project_manager', organisationRole: 'consultant', permissions: [], disciplineId: memberDiscipline }] },
  });
  const list = [{ id: 'd-arch' }, { id: 'd-qs' }];
  it('prefers the project discipline, then the person\'s own, and only if offered', () => {
    expect(defaultDisciplineId(session('d-qs', 'd-arch'), 'p', list)).toBe('d-arch');
    expect(defaultDisciplineId(session('d-qs', null), 'p', list)).toBe('d-qs');
    expect(defaultDisciplineId(session('gone', null), 'p', list)).toBe('');
    expect(defaultDisciplineId(null, 'p', list)).toBe('');
  });
});
