import { describe, expect, it } from 'vitest';

import { buildPersona } from '@/lib/persona';
import type { Session } from '@/types/api';

const session = (over: Partial<Session['access']> = {}): Session => ({
  user: { userId: 'u1', organisationId: 'o1', email: 'a@x.test', fullName: 'Eng. Wanjiru Kamau' },
  access: { systemRoles: [], systemPermissions: [], memberships: [{ projectId: 'p1', role: 'main_consultant_engineer', organisationRole: 'consultant', permissions: ['defect:view'] }], ...over },
});

describe('buildPersona', () => {
  it('is the signed-in person, with their role on this project', () => {
    expect(buildPersona(session(), 'p1')).toMatchObject({ name: 'Eng. Wanjiru Kamau', roleTitle: 'Main Consultant Engineer', portal: 'internal' });
  });

  it('keeps the real session, so permissions come from the server and not from the screen', () => {
    const s = session();
    expect(buildPersona(s, 'p1').session).toBe(s);
  });

  it('describes an administrator with no project role as one', () => {
    const admin = session({ systemRoles: ['ict_admin'], memberships: [] });
    expect(buildPersona(admin, 'p1').roleTitle).toBe('Administrator');
  });
});
