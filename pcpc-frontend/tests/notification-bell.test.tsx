import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { groupNotifications, NotificationBell, notificationHref, timeAgo } from '@/components/shell/NotificationBell';
import type { ApiInbox, ApiNotification, Membership, Session } from '@/types/api';

const push = vi.fn();
const markRead = vi.fn();
const markAll = vi.fn();
let inbox: ApiInbox;
let failed = false;
let session: Session;
let params: { projectId?: string } = {};

vi.mock('next/navigation', () => ({ useRouter: () => ({ push }), useParams: () => params }));
vi.mock('@/lib/session', () => ({ useSession: () => ({ session }) }));
vi.mock('@/lib/queries', () => ({
  useInbox: () => ({ data: failed ? undefined : inbox, isError: failed }),
  useMarkNotificationRead: () => ({ mutate: markRead }),
  useMarkAllNotificationsRead: () => ({ mutate: markAll, isPending: false }),
}));
vi.setConfig({ testTimeout: 30_000 });

const note = (id: string, over: Partial<ApiNotification> = {}): ApiNotification => ({
  id,
  projectId: 'p1',
  category: 'instruction',
  event: 'instruction.submitted',
  entityType: 'instruction',
  entityId: `i-${id}`,
  title: `INS-000${id} submitted for verification`,
  body: 'Replace cracked lintel',
  createdAt: new Date().toISOString(),
  readAt: null,
  ...over,
});

beforeEach(() => {
  vi.clearAllMocks();
  failed = false;
  params = {};
  inbox = { unreadCount: 0, items: [] };
  session = {
    user: { userId: 'u1', organisationId: 'o1', email: 'a@x.test', fullName: 'Wanjiru Kamau' },
    access: { systemRoles: [], systemPermissions: [], memberships: [{ projectId: 'p1', role: 'clerk_of_works', organisationRole: 'client', permissions: ['progress:view'] } as Membership] },
  };
});

describe('the notification bell', () => {
  it('shows no number when nothing is unread', () => {
    render(<NotificationBell />);
    expect(screen.getByRole('button', { name: 'Notifications' })).toBeInTheDocument();
  });

  it('shows a plain dot when something is unread, never a number', () => {
    inbox = { unreadCount: 12, items: [note('1')] };
    render(<NotificationBell />);
    const bell = screen.getByRole('button', { name: 'Notifications, unread' });
    expect(bell).not.toHaveTextContent(/\d/);
    expect(screen.getByTestId('unread-dot')).toBeInTheDocument();
  });

  it('says so when there is nothing yet, and when the inbox could not be loaded', async () => {
    const user = userEvent.setup({ delay: null });
    const view = render(<NotificationBell />);
    await user.click(screen.getByRole('button', { name: 'Notifications' }));
    expect(screen.getByText(/nothing yet/i)).toBeInTheDocument();
    view.unmount();
    failed = true;
    render(<NotificationBell />);
    await user.click(screen.getByRole('button', { name: 'Notifications' }));
    expect(screen.getByText(/could not load your notifications/i)).toBeInTheDocument();
  });

  it('marks a message read and opens its instruction when chosen', async () => {
    inbox = { unreadCount: 1, items: [note('1')] };
    render(<NotificationBell />);
    const user = userEvent.setup({ delay: null });
    await user.click(screen.getByRole('button', { name: 'Notifications, unread' }));
    await user.click(within(screen.getByRole('dialog', { name: 'Notifications' })).getByRole('button', { name: /INS-0001 submitted/ }));
    expect(markRead).toHaveBeenCalledWith('1');
    expect(push).toHaveBeenCalledWith('/projects/p1/sim/instructions?open=i-1');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('does not mark an already-read message again', async () => {
    inbox = { unreadCount: 0, items: [note('2', { readAt: new Date().toISOString() })] };
    render(<NotificationBell />);
    const user = userEvent.setup({ delay: null });
    await user.click(screen.getByRole('button', { name: 'Notifications' }));
    await user.click(screen.getByRole('button', { name: /INS-0002/ }));
    expect(markRead).not.toHaveBeenCalled();
    expect(push).toHaveBeenCalled();
  });

  it('marks everything read, and disables the button when nothing is unread', async () => {
    inbox = { unreadCount: 2, items: [note('1'), note('2')] };
    const user = userEvent.setup({ delay: null });
    const view = render(<NotificationBell />);
    await user.click(screen.getByRole('button', { name: /Notifications, unread/ }));
    await user.click(screen.getByRole('button', { name: 'Mark all read' }));
    expect(markAll).toHaveBeenCalledTimes(1);
    view.unmount();
    inbox = { unreadCount: 0, items: [note('1', { readAt: new Date().toISOString() })] };
    render(<NotificationBell />);
    await user.click(screen.getByRole('button', { name: 'Notifications' }));
    expect(screen.getByRole('button', { name: 'Mark all read' })).toBeDisabled();
  });

  it('closes with Escape', async () => {
    inbox = { unreadCount: 1, items: [note('1')] };
    render(<NotificationBell />);
    const user = userEvent.setup({ delay: null });
    await user.click(screen.getByRole('button', { name: /Notifications/ }));
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});

describe('one line per entry', () => {
  const sameEntry = (id: string, over: Partial<ApiNotification> = {}) => note(id, { entityId: 'i-7', title: `INS-0007 update ${id}`, ...over });

  it('groups messages about the same entry, newest first, and keeps the unread ones', () => {
    const groups = groupNotifications([sameEntry('3'), sameEntry('2', { readAt: new Date().toISOString() }), sameEntry('1'), note('9')]);
    expect(groups.map((g) => [g.latest.id, g.count, g.unreadIds])).toEqual([['3', 3, ['3', '1']], ['9', 1, ['9']]]);
  });

  it('shows an entry with several updates as one line, and marks all of them read when chosen', async () => {
    inbox = { unreadCount: 3, items: [sameEntry('3'), sameEntry('2'), sameEntry('1')] };
    render(<NotificationBell />);
    const user = userEvent.setup({ delay: null });
    await user.click(screen.getByRole('button', { name: /Notifications/ }));
    const dialog = screen.getByRole('dialog', { name: 'Notifications' });
    expect(within(dialog).getAllByRole('listitem')).toHaveLength(1);
    expect(within(dialog).getByText(/3 updates/)).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: /INS-0007 update 3/ }));
    expect(markRead.mock.calls.map((c) => c[0]).sort()).toEqual(['1', '2', '3']);
    expect(push).toHaveBeenCalledWith('/projects/p1/sim/instructions?open=i-7');
  });
});

describe('this project or all projects', () => {
  const two = () => [note('1', { projectId: 'p1', title: 'On project one' }), note('2', { projectId: 'p2', title: 'On project two' })];

  it('offers the choice only inside a project, and narrows the list to it', async () => {
    inbox = { unreadCount: 2, items: two() };
    const user = userEvent.setup({ delay: null });
    const outside = render(<NotificationBell />);
    await user.click(screen.getByRole('button', { name: /Notifications/ }));
    expect(screen.queryByRole('button', { name: 'This project' })).toBeNull();
    outside.unmount();
    params = { projectId: 'p1' };
    render(<NotificationBell />);
    await user.click(screen.getByRole('button', { name: /Notifications/ }));
    expect(screen.getByText('On project two')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'This project' }));
    expect(screen.getByText('On project one')).toBeInTheDocument();
    expect(screen.queryByText('On project two')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'All projects' }));
    expect(screen.getByText('On project two')).toBeInTheDocument();
  });
});

describe('where a message opens', () => {
  it('opens the instruction in the Site Instruction Book, whatever the message is about', () => {
    expect(notificationHref(note('1', { event: 'instruction.issued' }))).toBe('/projects/p1/sim/instructions?open=i-1');
    expect(notificationHref(note('1', { event: 'instruction.acknowledged' }))).toBe('/projects/p1/sim/instructions?open=i-1');
  });

  it('opens an alert about a quiet contractor with the reminder ready, but not other alerts', () => {
    expect(notificationHref(note('1', { event: 'alert.overdue' }))).toBe('/projects/p1/sim/instructions?open=i-1&remind=1');
    expect(notificationHref(note('1', { event: 'alert.unacknowledged' }))).toBe('/projects/p1/sim/instructions?open=i-1&remind=1');
    expect(notificationHref(note('1', { event: 'alert.verification_waiting' }))).toBe('/projects/p1/sim/instructions?open=i-1');
    expect(notificationHref(note('1', { event: 'alert.summary', entityType: 'project' }))).toBe('/projects/p1');
  });

  it('words the age of a message plainly', () => {
    const now = new Date('2026-11-14T12:00:00Z').getTime();
    expect(timeAgo('2026-11-14T11:59:40Z', now)).toBe('just now');
    expect(timeAgo('2026-11-14T11:15:00Z', now)).toBe('45 min ago');
    expect(timeAgo('2026-11-14T09:00:00Z', now)).toBe('3 h ago');
    expect(timeAgo('2026-11-13T09:00:00Z', now)).toBe('yesterday');
    expect(timeAgo('2026-11-10T12:00:00Z', now)).toBe('4 days ago');
  });
});

describe('which project a notice is about', () => {
  it('shows the project\'s reference and name under the title, not only the code', async () => {
    const user = userEvent.setup({ delay: null });
    inbox = { unreadCount: 1, items: [note('1', { projectName: 'Kilimani Primary School', projectReference: 'PRJ-0012', projectSlug: 'kilimani-primary-school' })] };
    render(<NotificationBell />);
    await user.click(screen.getByRole('button', { name: /notifications/i }));
    expect(screen.getByText('PRJ-0012 · Kilimani Primary School')).toBeInTheDocument();
  });

  it('still shows a notice that has no project details yet, and opens the project by its name when it has one', async () => {
    const user = userEvent.setup({ delay: null });
    inbox = { unreadCount: 2, items: [note('1'), note('2', { projectSlug: 'kilimani-primary-school' })] };
    render(<NotificationBell />);
    await user.click(screen.getByRole('button', { name: /notifications/i }));
    expect(screen.getByText(/INS-0001 submitted/)).toBeInTheDocument();
    expect(notificationHref(note('1'))).toBe('/projects/p1/sim/instructions?open=i-1');
    expect(notificationHref(note('2', { projectSlug: 'kilimani-primary-school' }))).toBe('/projects/kilimani-primary-school/sim/instructions?open=i-2');
  });
});
