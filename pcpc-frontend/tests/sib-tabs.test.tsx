import { render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { MovedTo } from '@/components/shell/MovedTo';
import { SibTabs } from '@/components/sim/SibTabs';
import type { Membership, Session } from '@/types/api';

let session: Session;
const replace = vi.fn();
let query = '';
vi.mock('next/navigation', () => ({ useRouter: () => ({ replace }), useSearchParams: () => new URLSearchParams(query), useParams: () => ({ projectId: 'p1' }) }));
vi.mock('@/lib/session', () => ({ useSession: () => ({ session }) }));

const as = (permissions: string[]): Session => ({
  user: { userId: 'u1', organisationId: 'o1', email: 'a@x.test', fullName: 'A Person' },
  access: { systemRoles: [], systemPermissions: [], memberships: [{ projectId: 'p1', role: 'consultant', organisationRole: 'consultant', permissions } as Membership] },
});
const links = () => within(screen.getByRole('navigation', { name: /site instruction book screens/i })).getAllByRole('link');

beforeEach(() => {
  replace.mockClear();
  query = '';
  session = as(['project:view', 'sim_page:view', 'site_visit:view', 'instruction:view', 'suggestion:view']);
});

describe('the screens of the Site Instruction Book', () => {
  it('offer inspections, observations, instructions and suggestions, and mark the one the person is on', () => {
    render(<SibTabs projectId="p1" current="observations" />);
    expect(links().map((link) => link.textContent)).toEqual(['Inspections', 'Observations', 'Instructions', 'Suggestions']);
    expect(screen.getByRole('link', { name: 'Observations' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Suggestions' })).toHaveAttribute('href', '/projects/p1/sim/suggestions');
  });

  it('show each person only what they may open, and nothing when there is only one', () => {
    session = as(['project:view', 'sim_page:view', 'instruction:view']);
    const first = render(<SibTabs projectId="p1" current="inspections" />);
    expect(links().map((link) => link.textContent)).toEqual(['Inspections', 'Instructions']);
    first.unmount();
    session = as(['project:view', 'sim_page:view']);
    const { container } = render(<SibTabs projectId="p1" current="inspections" />);
    expect(container).toBeEmptyDOMElement();
  });

  it('puts the number of instructions waiting for the person on the Instructions tab, and says so in words', () => {
    render(<SibTabs projectId="p1" current="inspections" waiting={3} />);
    expect(screen.getByRole('link', { name: /instructions 3 instructions waiting for you/i })).toBeInTheDocument();
  });

  it('shows no number when nothing waits', () => {
    render(<SibTabs projectId="p1" current="inspections" waiting={0} />);
    expect(screen.getByRole('link', { name: 'Instructions' })).toBeInTheDocument();
  });
});

describe('the old addresses of those screens', () => {
  it('lead to the Site Instruction Book and keep what they carried, so a notification still opens its instruction', () => {
    query = 'open=i1';
    render(<MovedTo to="/sim/instructions" />);
    expect(replace).toHaveBeenCalledWith('/projects/p1/sim/instructions?open=i1');
  });

  it('carry an observation or a suggestion to the instruction being written from it', () => {
    query = 'suggestion=s1';
    render(<MovedTo to="/sim/instructions" />);
    expect(replace).toHaveBeenCalledWith('/projects/p1/sim/instructions?suggestion=s1');
  });
});
