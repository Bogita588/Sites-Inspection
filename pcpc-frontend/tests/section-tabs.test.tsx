import { render, screen, within } from '@testing-library/react';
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
const tabs = () => within(screen.getByRole('navigation')).getAllByRole('link').map((link) => link.textContent);

beforeEach(() => {
  pathname = '/projects/p1/sim';
  session = as(ALL);
});

describe('the tabs across the top of a section (for phones and tablets)', () => {
  it('show the screens of Progress, and keep Instructions and Progress apart', () => {
    pathname = '/projects/p1/progress/instructions';
    render(<SectionTabs projectId="p1" />);
    expect(tabs()).toEqual(['Instructions', 'Progress and time']);
    expect(screen.getByRole('link', { name: 'Instructions' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: /progress and time/i })).not.toHaveAttribute('aria-current');
  });

  it('link to the screens of the project', () => {
    pathname = '/projects/p1/progress';
    render(<SectionTabs projectId="p1" />);
    expect(screen.getByRole('link', { name: 'Instructions' })).toHaveAttribute('href', '/projects/p1/progress/instructions');
  });

  it('show only the screens the person may open, and nothing when there is only one', () => {
    pathname = '/projects/p1/progress';
    session = as(['project:view', 'progress:view']);
    const { container } = render(<SectionTabs projectId="p1" />);
    expect(container).toBeEmptyDOMElement();
  });

  it('are not shown on screens that are not inside a section with screens', () => {
    for (const path of ['/projects/p1', '/projects/p1/team', '/projects/p1/documents', '/projects/p1/reports', '/projects/p1/sim', '/projects/p1/sim/observations']) {
      pathname = path;
      const { container, unmount } = render(<SectionTabs projectId="p1" />);
      expect(container, path).toBeEmptyDOMElement();
      unmount();
    }
  });

  it('give way to the sidebar, which lists the same screens, on wide screens', () => {
    pathname = '/projects/p1/progress';
    render(<SectionTabs projectId="p1" />);
    expect(screen.getByRole('navigation').className).toMatch(/lg:hidden/);
  });
});
