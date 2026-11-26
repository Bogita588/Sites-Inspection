import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { AppShell } from '@/components/shell/AppShell';
import type { ApiOverview, Membership, Session } from '@/types/api';

let pathname = '/projects';
let params: { projectId?: string } = {};
const replace = vi.fn();
const push = vi.fn();
const logout = vi.fn().mockResolvedValue(undefined);
let session: Session;
let overview: ApiOverview = { projects: [], inspections: [] };

vi.mock('next/navigation', () => ({ useParams: () => params, usePathname: () => pathname, useRouter: () => ({ replace, push }) }));
vi.mock('@/lib/session', () => ({ useSession: () => ({ session, logout }), SESSION_KEY: ['session'] }));
vi.mock('@/lib/queries', () => ({
  useProjectLookup: (key: string | undefined) => ({ data: key ? { id: key, slug: key } : undefined }),
  useProject: (id: string | undefined) => ({ data: id ? { id, name: 'Karen Villas', reference: 'PRJ-0001' } : undefined }),
  useProjects: () => ({ data: [{ id: 'p1', name: 'Karen Villas', reference: 'PRJ-0001' }, { id: 'p2', name: 'Westlands Tower', reference: 'PRJ-0002' }, { id: 'p3', name: 'Lakeside Hotel', reference: 'PRJ-0003' }] }),
  useMyOverview: () => ({ data: overview }),
  useInbox: () => ({ data: { unreadCount: 0, items: [] }, isError: false }),
  useMarkNotificationRead: () => ({ mutate: vi.fn() }),
  useMarkAllNotificationsRead: () => ({ mutate: vi.fn(), isPending: false }),
}));
vi.setConfig({ testTimeout: 30_000 });

const ALL = ['project:view', 'sim_page:view', 'site_visit:view', 'instruction:view', 'progress:view', 'document:view'];
const as = (permissions: string[], extra: Partial<Session['access']> = {}): Session => ({
  user: { userId: 'u1', organisationId: 'o1', email: 'a@x.test', fullName: 'Wanjiru Kamau' },
  access: { systemRoles: [], systemPermissions: [], memberships: [{ projectId: 'p1', role: 'consultant', organisationRole: 'consultant', permissions } as Membership], ...extra },
});

const sidebar = () => screen.getAllByRole('navigation', { name: 'Primary' })[0]!;
const names = () => within(sidebar()).getAllByRole('link').map((link) => link.textContent?.replace(/\d+$/, '').trim());

beforeEach(() => {
  vi.clearAllMocks();
  pathname = '/projects';
  params = {};
  overview = { projects: [], inspections: [] };
  session = as(ALL);
});

describe('the first page\'s sidebar', () => {
  it('has Projects at the top and the person\'s settings below', () => {
    render(<AppShell>page</AppShell>);
    expect(names()).toEqual(['Projects', 'Calendar']);
    const settings = screen.getByLabelText('Your settings');
    expect(within(settings).getByRole('button', { name: /dark mode/i })).toBeInTheDocument();
    expect(within(settings).getByRole('link', { name: /my account/i })).toHaveAttribute('href', '/account');
    expect(within(settings).getByRole('button', { name: /sign out/i })).toBeInTheDocument();
    expect(within(settings).getByText(/wanjiru kamau/i)).toBeInTheDocument();
  });

  it('offers Management to the main consultant and to project managers only, on the first page and inside a project', () => {
    render(<AppShell>page</AppShell>);
    expect(names()).toEqual(['Projects', 'Calendar']);
    document.body.innerHTML = '';
    session = as(ALL, { systemPermissions: ['oversight:view'] });
    const first = render(<AppShell>page</AppShell>);
    expect(within(sidebar()).getByRole('link', { name: 'Management' })).toHaveAttribute('href', '/oversight');
    expect(within(sidebar()).getByRole('link', { name: 'Calendar' })).toHaveAttribute('href', '/calendar');
    first.unmount();
    session = as([...ALL, 'oversight:view']);
    params = { projectId: 'p1' };
    pathname = '/projects/p1';
    render(<AppShell>page</AppShell>);
    expect(within(sidebar()).getByRole('link', { name: 'Management' })).toHaveAttribute('href', '/oversight');
  });

  it('has a dark mode button that switches the page and says whether it is on, here and inside a project', async () => {
    const user = userEvent.setup({ delay: null });
    document.documentElement.classList.remove('dark');
    render(<AppShell>page</AppShell>);
    const button = within(screen.getByLabelText('Your settings')).getByRole('button', { name: /dark mode/i });
    expect(button).toHaveAttribute('aria-pressed', 'false');
    await user.click(button);
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(button).toHaveAttribute('aria-pressed', 'true');
    expect(push).not.toHaveBeenCalled();
    expect(logout).not.toHaveBeenCalled();
    document.documentElement.classList.remove('dark');
    window.localStorage.removeItem('pcpc-theme');
    document.body.innerHTML = '';
    params = { projectId: 'p1' };
    pathname = '/projects/p1';
    render(<AppShell>page</AppShell>);
    expect(screen.getAllByRole('button', { name: /dark mode/i }).length).toBeGreaterThan(0);
  });

  it('signs the person out and goes to the sign-in page', async () => {
    render(<AppShell>page</AppShell>);
    await userEvent.setup({ delay: null }).click(within(screen.getByLabelText('Your settings')).getByRole('button', { name: /sign out/i }));
    expect(logout).toHaveBeenCalledTimes(1);
    await vi.waitFor(() => expect(replace).toHaveBeenCalledWith('/login'));
  });

  it('offers Administration to an administrator only', () => {
    const first = render(<AppShell>page</AppShell>);
    expect(names()).not.toContain('Administration');
    first.unmount();
    session = as([], { systemRoles: ['ict_admin'], memberships: [] });
    render(<AppShell>page</AppShell>);
    expect(names()).toEqual(['Projects', 'Calendar', 'Administration']);
  });

  it('has no project menu: no Overview, Site Instruction Book or Progress', () => {
    render(<AppShell>page</AppShell>);
    for (const gone of ['Overview', 'Site Instruction Book', 'Progress', 'Reports', 'Docs', 'Team']) expect(names()).not.toContain(gone);
  });
});

describe('a project\'s sidebar', () => {
  const open = (path = '/projects/p1') => {
    params = { projectId: 'p1' };
    pathname = path;
    return render(<AppShell>page</AppShell>);
  };

  it('keeps the workspace at the top and adds the project below it: Projects, Calendar, then Overview, Site Instruction Book, Progress, Reports, Docs, Team', () => {
    open();
    // The Site Instruction Book's two screens are always listed under it: Inspections, Follow-up.
    expect(names()).toEqual(['Projects', 'Calendar', 'Overview', 'Site Instruction Book', 'Inspections', 'Follow-up', 'Progress', 'Reports', 'Docs', 'Team']);
    expect(within(screen.getByRole('group', { name: 'This project' })).getAllByRole('link').map((link) => link.textContent?.trim())).toContain('Overview');
  });

  it('does not change the menu when a project is opened: what was there stays, in the same order, and the footer is the same', () => {
    session = as([...ALL, 'oversight:view'], { systemRoles: ['ict_admin'] });
    const before = render(<AppShell>page</AppShell>);
    const workspace = names();
    expect(workspace).toEqual(['Projects', 'Calendar', 'Management', 'Administration']);
    const footerBefore = [...screen.getByLabelText('Your settings').querySelectorAll('a, button')].map((el) => el.textContent?.trim());
    before.unmount();
    open();
    expect(names().slice(0, workspace.length)).toEqual(workspace);
    expect(names().length).toBeGreaterThan(workspace.length);
    const footerAfter = [...screen.getByLabelText('Your settings').querySelectorAll('a, button')].map((el) => el.textContent?.trim());
    expect(footerAfter).toEqual(footerBefore);
    expect(screen.queryByRole('link', { name: /all projects/i })).toBeNull();
  });

  it('lists only the sections that exist: nothing greyed out or marked as coming soon', () => {
    open();
    expect(screen.queryByText(/soon/i)).toBeNull();
    expect(sidebar().querySelector('[aria-disabled="true"]')).toBeNull();
  });

  it('shows the project\'s name at the top, with a way to switch to another project', async () => {
    open();
    const switcher = within(screen.getByLabelText('This project')).getByRole('button', { name: /switch project/i });
    expect(switcher).toHaveTextContent('Karen Villas');
    expect(switcher).toHaveTextContent('PRJ-0001');
    await userEvent.setup({ delay: null }).click(switcher);
    const list = screen.getByRole('listbox', { name: /your projects/i });
    expect(within(list).getAllByRole('link').map((link) => [link.textContent, link.getAttribute('href')])).toEqual([
      ['Westlands TowerPRJ-0002', '/projects/p2'],
      ['Lakeside HotelPRJ-0003', '/projects/p3'],
    ]);
    expect(within(list).queryByText('Karen Villas')).toBeNull();
  });

  it('also puts the switcher in the header, which is where a tablet reaches it because its rail has no room', async () => {
    open();
    const inHeader = screen.getAllByRole('button', { name: /switch project/i }).filter((button) => !screen.getByLabelText('This project').contains(button));
    expect(inHeader).toHaveLength(1);
    expect(inHeader[0]!.closest('div.hidden')?.className).toMatch(/md:block lg:hidden/);
    await userEvent.setup({ delay: null }).click(inHeader[0]!);
    expect(within(screen.getByRole('listbox', { name: /your projects/i })).getAllByRole('link')).toHaveLength(2);
  });

  it('shows each rail item\'s name under its icon on a tablet, not only to a screen reader', () => {
    open();
    const label = within(sidebar()).getByText('Projects');
    expect(label.className).not.toMatch(/sr-only/);
    expect(label.className).toMatch(/md:text-2xs/);
  });

  it('closes the switcher with Escape', async () => {
    open();
    const user = userEvent.setup({ delay: null });
    await user.click(within(screen.getByLabelText('This project')).getByRole('button', { name: /switch project/i }));
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  it('flags the Site Instruction Book with how many instructions wait on this person, and flags nothing when none does', () => {
    overview = { projects: [{ projectId: 'p1', role: 'consultant', organisationRole: 'consultant', openInspections: 3, awaitingYou: 5 }], inspections: [] };
    const first = open();
    expect(within(sidebar()).getByRole('link', { name: /site instruction book/i })).toHaveTextContent('5');
    // On a tablet the number sits on the icon, where before there was only a dot.
    expect(within(sidebar()).getByLabelText('5 need attention').className).toMatch(/md:absolute/);
    expect(within(sidebar()).getByRole('link', { name: /^progress(?! and)/i })).not.toHaveTextContent(/\d/);
    first.unmount();
    // Open inspections alone are not something waiting on the person, so they do not make a number.
    overview = { projects: [{ projectId: 'p1', role: 'consultant', organisationRole: 'consultant', openInspections: 3, awaitingYou: 0 }], inspections: [] };
    open();
    expect(within(sidebar()).getByRole('link', { name: /site instruction book/i })).not.toHaveTextContent(/\d/);
  });

  it('flags only what waits on this person on THIS project', () => {
    overview = { projects: [{ projectId: 'p2', role: 'consultant', organisationRole: 'consultant', openInspections: 5, awaitingYou: 4 }], inspections: [] };
    open();
    expect(within(sidebar()).getByRole('link', { name: /site instruction book/i })).not.toHaveTextContent(/\d/);
  });

  it('lists only the Site Instruction Book for the observations, instructions and suggestions: no screens of their own in the menu', () => {
    open('/projects/p1/sim/observations');
    expect(within(sidebar()).queryByRole('link', { name: 'Observations' })).toBeNull();
    expect(within(sidebar()).queryByRole('link', { name: 'Suggestions' })).toBeNull();
    expect(within(sidebar()).getByRole('link', { name: /^site instruction book/i })).toHaveAttribute('aria-current', 'page');
  });

  it('sends a person who opens a specific inspection to Site Instruction Book in the menu', () => {
    open('/projects/p1/sim/abc-123');
    expect(within(sidebar()).getByRole('link', { name: /^site instruction book/i })).toHaveAttribute('aria-current', 'page');
    expect(within(sidebar()).getByRole('link', { name: 'Site Instruction Book' })).toHaveAttribute('aria-current', 'page');
    expect(within(sidebar()).getByRole('link', { name: /^progress/i })).not.toHaveAttribute('aria-current');
  });

  it('has Progress as one entry, with no Instructions screen of its own', () => {
    open('/projects/p1/progress');
    expect(within(sidebar()).queryByRole('list', { name: /progress screens/i })).toBeNull();
    expect(within(sidebar()).getByRole('link', { name: /^progress/i })).toHaveAttribute('aria-current', 'page');
    expect(within(sidebar()).getByRole('link', { name: /site instruction book/i })).not.toHaveAttribute('aria-current');
  });

  it('keeps the person in Reports on a field report', () => {
    open('/projects/p1/reports/report-9');
    expect(within(sidebar()).getByRole('link', { name: /^reports/i })).toHaveAttribute('aria-current', 'page');
    expect(within(sidebar()).getByRole('link', { name: /^progress/i })).not.toHaveAttribute('aria-current');
  });

  it('marks the Overview as current only on the overview', () => {
    open('/projects/p1');
    expect(within(sidebar()).getByRole('link', { name: 'Overview' })).toHaveAttribute('aria-current', 'page');
    document.body.innerHTML = '';
    open('/projects/p1/team');
    expect(within(sidebar()).getByRole('link', { name: 'Overview' })).not.toHaveAttribute('aria-current');
    expect(within(sidebar()).getByRole('link', { name: 'Team' })).toHaveAttribute('aria-current', 'page');
  });

  it('shows each person only the sections and screens their role allows', () => {
    session = as(['project:view', 'instruction:view']);
    open();
    expect(names()).toEqual(['Projects', 'Calendar', 'Overview', 'Site Instruction Book', 'Team']);
  });

  it('has no bottom bar on a phone: a menu icon on the left opens the side drawer with the project\'s sections', async () => {
    const user = userEvent.setup({ delay: null });
    open();
    expect(screen.getAllByRole('navigation', { name: 'Primary' })).toHaveLength(1);
    expect(screen.queryByRole('dialog', { name: 'Menu' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Open menu' }));
    const drawer = screen.getByRole('dialog', { name: 'Menu' });
    const names = within(within(drawer).getByRole('navigation', { name: 'Primary' })).getAllByRole('link').map((link) => link.textContent?.replace(/\d+$/, '').trim());
    expect(names.slice(0, 3)).toEqual(['Projects', 'Calendar', 'Overview']);
    expect(names).toContain('Site Instruction Book');
    expect(within(drawer).getByRole('link', { name: /my account/i })).toBeInTheDocument();
    expect(within(drawer).getByRole('button', { name: /sign out/i })).toBeInTheDocument();
  });

  it('opens the same drawer outside a project, and closes it with the close button, Escape or a tap on a link', async () => {
    const user = userEvent.setup({ delay: null });
    render(<AppShell>page</AppShell>);
    await user.click(screen.getByRole('button', { name: 'Open menu' }));
    expect(within(screen.getByRole('dialog', { name: 'Menu' })).getByRole('link', { name: 'Calendar' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog', { name: 'Menu' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Open menu' }));
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: 'Menu' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Open menu' }));
    await user.click(within(screen.getByRole('dialog', { name: 'Menu' })).getByRole('link', { name: 'Calendar' }));
    expect(screen.queryByRole('dialog', { name: 'Menu' })).toBeNull();
  });

  it('flags the Site Instruction Book with the instructions waiting on a contractor, clerk of works or project manager, and not Progress', () => {
    overview = { projects: [{ projectId: 'p1', role: 'project_manager', organisationRole: 'consultant', openInspections: 0, awaitingYou: 4 }], inspections: [] };
    open('/projects/p1/progress');
    expect(within(sidebar()).getByRole('link', { name: /site instruction book/i })).toHaveTextContent('4');
    expect(within(sidebar()).getByRole('link', { name: /^progress/i })).not.toHaveTextContent(/\d/);
  });

  it('flags the consultants\' questions to answer on Site Instruction Book, and flags nothing when nothing waits', () => {
    overview = { projects: [{ projectId: 'p1', role: 'consultant', organisationRole: 'consultant', openInspections: 0, awaitingYou: 2 }], inspections: [] };
    const first = open('/projects/p1/sim/instructions');
    expect(within(sidebar()).getByRole('link', { name: /site instruction book/i })).toHaveTextContent('2');
    expect(within(sidebar()).getByRole('link', { name: /^progress(?! and)/i })).not.toHaveTextContent(/\d/);
    first.unmount();
    overview = { projects: [{ projectId: 'p1', role: 'project_manager', organisationRole: 'consultant', openInspections: 0, awaitingYou: 0 }], inspections: [] };
    open('/projects/p1/progress');
    expect(within(sidebar()).getByRole('link', { name: /^progress(?! and)/i })).not.toHaveTextContent(/\d/);
  });

  it('shows the flag on the drawer\'s Site Instruction Book entry too', async () => {
    const user = userEvent.setup({ delay: null });
    overview = { projects: [{ projectId: 'p1', role: 'consultant', organisationRole: 'consultant', openInspections: 0, awaitingYou: 2 }], inspections: [] };
    open();
    await user.click(screen.getByRole('button', { name: 'Open menu' }));
    expect(within(screen.getByRole('dialog', { name: 'Menu' })).getByRole('link', { name: /site instruction book/i })).toHaveTextContent('2');
  });
});
