import { render } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { SectionTabs } from '@/components/shell/SectionTabs';
import type { Membership, Session } from '@/types/api';

let pathname = '/projects/p1/sim';
let session: Session;
vi.mock('next/navigation', () => ({ usePathname: () => pathname }));
vi.mock('@/lib/session', () => ({ useSession: () => ({ session }) }));

const ALL = ['project:view', 'sim_page:view', 'site_visit:view', 'instruction:view', 'progress:view', 'document:view'];
const as = (permissions: string[]): Session => ({
  user: { userId: 'u1', organisationId: 'o1', email: 'a@x.test', fullName: 'A Person' },
  access: { systemRoles: [], systemPermissions: [], memberships: [{ projectId: 'p1', role: 'consultant', organisationRole: 'consultant', permissions } as Membership] },
});

beforeEach(() => {
  pathname = '/projects/p1/sim';
  session = as(ALL);
});

describe('the tabs across the top of a section (for phones and tablets)', () => {
  it('are not shown on screens that are not inside a section with screens', () => {
    for (const path of ['/projects/p1', '/projects/p1/team', '/projects/p1/documents', '/projects/p1/reports', '/projects/p1/sim', '/projects/p1/sim/observations', '/projects/p1/progress']) {
      pathname = path;
      const { container, unmount } = render(<SectionTabs projectId="p1" />);
      expect(container, path).toBeEmptyDOMElement();
      unmount();
    }
  });
});
