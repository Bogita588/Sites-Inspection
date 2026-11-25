import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { CalendarScreen } from '@/components/calendar/CalendarScreen';
import type { ApiCalendar, Membership, Session } from '@/types/api';

const push = vi.fn();
const mutateAsync = vi.fn();
const refetch = vi.fn();
const useCalendar = vi.fn();
let state: { data?: ApiCalendar; isError?: boolean; isFetching?: boolean } = {};
let session: Session;

vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));
vi.mock('@/lib/session', () => ({ useSession: () => ({ session }) }));
vi.mock('@/lib/use-save', () => ({ useSave: () => async (work: () => Promise<unknown>) => void (await work()) }));
vi.mock('@/lib/queries', () => ({
  useCalendar: (...args: unknown[]) => (useCalendar(...args), { ...state, refetch }),
  useOpenInspection: () => ({ mutateAsync }),
  useProjects: () => ({ data: [{ id: 'p1', name: 'Karen Villas', reference: 'PRJ-0001' }, { id: 'p2', name: 'Westlands Tower', reference: 'PRJ-0002' }] }),
}));
vi.setConfig({ testTimeout: 30_000 });

const NOW = new Date(2026, 10, 15, 10, 0); // Sunday 15 November 2026
const as = (permissions: string[]): Session => ({
  user: { userId: 'u1', organisationId: 'o1', email: 'a@x.test', fullName: 'Wanjiru Kamau' },
  access: { systemRoles: [], systemPermissions: [], memberships: [{ projectId: 'p1', role: 'consultant', organisationRole: 'consultant', permissions } as Membership] },
});
const calendar: ApiCalendar = {
  from: '2026-10-26',
  to: '2026-12-06',
  projects: [{ id: 'p1', reference: 'PRJ-0001', name: 'Karen Villas', start: '2026-01-12', plannedEnd: '2026-12-18', revisedEnd: '2026-12-28', extensionDays: 10 }],
  events: [
    { kind: 'inspection', date: new Date(2026, 10, 17, 9, 0).toISOString(), projectId: 'p1', entityId: 'v1', reference: 'SV-0001', title: 'Slab review', status: 'open', detail: 'Level 3', overdue: false },
    { kind: 'instruction_due', date: '2026-11-20', projectId: 'p1', entityId: 'i1', reference: 'INS-0001', title: 'Replace the rebar', status: 'issued', detail: null, overdue: false },
    { kind: 'instruction_due', date: '2026-11-10', projectId: 'p1', entityId: 'i2', reference: 'INS-0002', title: 'Seal the roof', status: 'issued', detail: null, overdue: true },
  ],
};

const day = (name: RegExp) => screen.getByRole('button', { name });
const panel = () => screen.getByRole('complementary', { name: 'Chosen day' });

beforeEach(() => {
  vi.clearAllMocks();
  state = { data: calendar };
  session = as(['sim_page:open', 'site_visit:view']);
  mutateAsync.mockResolvedValue({ id: 'new-visit' });
});

describe('the calendar', () => {
  it('opens on the current month, with today marked and chosen', () => {
    render(<CalendarScreen now={NOW} />);
    expect(screen.getByRole('heading', { name: 'November 2026' })).toBeInTheDocument();
    expect(day(/^Sunday 15 November/)).toHaveAttribute('aria-current', 'date');
    expect(day(/^Sunday 15 November/)).toHaveAttribute('aria-pressed', 'true');
    expect(within(panel()).getByRole('heading', { name: 'Sunday 15 November' })).toBeInTheDocument();
    // It asked for the whole grid, from the Monday before the 1st to the Sunday after the 30th.
    expect(useCalendar).toHaveBeenCalledWith('2026-10-26', '2026-12-06', undefined, { history: false });
  });

  it('shows what is on a day, and opens each thing where it belongs', async () => {
    render(<CalendarScreen now={NOW} />);
    await userEvent.click(day(/^Tuesday 17 November/));
    const link = within(panel()).getByRole('link', { name: /slab review/i });
    expect(link).toHaveAttribute('href', '/projects/p1/sim/v1');
    expect(within(panel()).getByText('09:00')).toBeInTheDocument();
    await userEvent.click(day(/^Friday 20 November/));
    expect(within(panel()).getByRole('link', { name: /replace the rebar/i })).toHaveAttribute('href', '/projects/p1/sim/instructions?open=i1');
  });

  it('flags a deadline that has passed', async () => {
    render(<CalendarScreen now={NOW} />);
    await userEvent.click(day(/^Tuesday 10 November/));
    expect(within(panel()).getByText(/deadline · late/i)).toBeInTheDocument();
  });

  it('says so when a day is empty', async () => {
    render(<CalendarScreen now={NOW} />);
    expect(within(panel()).getByText('Nothing on this day.')).toBeInTheDocument();
  });

  it('moves to the next and the previous month, and back to today', async () => {
    render(<CalendarScreen now={NOW} />);
    await userEvent.click(screen.getByRole('button', { name: 'Next month' }));
    expect(screen.getByRole('heading', { name: 'December 2026' })).toBeInTheDocument();
    expect(useCalendar).toHaveBeenLastCalledWith('2026-11-30', '2027-01-10', undefined, { history: false });
    await userEvent.click(screen.getByRole('button', { name: 'Previous month' }));
    await userEvent.click(screen.getByRole('button', { name: 'Previous month' }));
    expect(screen.getByRole('heading', { name: 'October 2026' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Today' }));
    expect(screen.getByRole('heading', { name: 'November 2026' })).toBeInTheDocument();
    expect(within(panel()).getByRole('heading', { name: 'Sunday 15 November' })).toBeInTheDocument();
  });

  it('lands on the first of another month, and follows a leading day into its own month', async () => {
    render(<CalendarScreen now={NOW} />);
    await userEvent.click(screen.getByRole('button', { name: 'Next month' }));
    expect(within(panel()).getByRole('heading', { name: 'Tuesday 1 December' })).toBeInTheDocument();
    await userEvent.click(day(/^Monday 30 November/));
    expect(screen.getByRole('heading', { name: 'November 2026' })).toBeInTheDocument();
  });

  it('shows the start and the end of the project, with the extension on the end', async () => {
    render(<CalendarScreen now={NOW} />);
    await userEvent.click(screen.getByRole('button', { name: 'Next month' }));
    await userEvent.click(day(/^Monday 28 December/));
    expect(within(panel()).getByText('Karen Villas is due to end')).toBeInTheDocument();
    expect(within(panel()).getByText(/moved on by 10 days/i)).toBeInTheDocument();
  });

  it('lists the month as an agenda', async () => {
    render(<CalendarScreen now={NOW} />);
    await userEvent.click(screen.getByRole('button', { name: 'Agenda' }));
    expect(screen.getByRole('heading', { name: 'Tuesday 17 November' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /replace the rebar/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Tuesday 17 November/ })).not.toBeInTheDocument();
  });

  it('narrows to one project, and shows everything again', async () => {
    render(<CalendarScreen now={NOW} />);
    await userEvent.click(screen.getByRole('button', { name: /^show/i }));
    await userEvent.click(screen.getByRole('checkbox', { name: 'Westlands Tower' }));
    expect(screen.getByRole('button', { name: /show \(changed\)/i })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /show everything again/i }));
    expect(screen.getByRole('checkbox', { name: 'Westlands Tower' })).toBeChecked();
  });

  it('hides a kind of item when it is switched off', async () => {
    render(<CalendarScreen now={NOW} />);
    await userEvent.click(day(/^Friday 20 November/));
    expect(within(panel()).getByRole('link', { name: /replace the rebar/i })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /^show/i }));
    await userEvent.click(screen.getByRole('checkbox', { name: 'Instruction deadlines' }));
    expect(within(panel()).queryByRole('link', { name: /replace the rebar/i })).not.toBeInTheDocument();
  });

  it('asks for history only when a history switch is on', async () => {
    render(<CalendarScreen now={NOW} />);
    await userEvent.click(screen.getByRole('button', { name: /^show/i }));
    await userEvent.click(screen.getByRole('checkbox', { name: /past inspections/i }));
    expect(useCalendar).toHaveBeenLastCalledWith('2026-10-26', '2026-12-06', undefined, { history: true });
  });

  it('draws the project timelines', () => {
    render(<CalendarScreen now={NOW} />);
    const bars = screen.getByRole('region', { name: 'Project timelines' });
    expect(within(bars).getByText(/karen villas \(prj-0001\)/i)).toBeInTheDocument();
    expect(within(bars).getByText(/\+10 days/)).toBeInTheDocument();
  });

  it('offers to retry when it cannot load', async () => {
    state = { isError: true };
    render(<CalendarScreen now={NOW} />);
    await userEvent.click(screen.getByRole('button', { name: /try again/i }));
    expect(refetch).toHaveBeenCalled();
  });
});

describe('a new inspection from the calendar', () => {
  it('opens the form with the chosen day already filled in, and schedules the inspection for that day', async () => {
    render(<CalendarScreen now={NOW} />);
    await userEvent.click(day(/^Tuesday 17 November/));
    await userEvent.click(screen.getByRole('button', { name: 'New inspection on 17 Nov' }));
    const form = screen.getByRole('dialog');
    expect(within(form).getByLabelText(/date and time/i)).toHaveValue('2026-11-17T09:00');
    await userEvent.selectOptions(within(form).getByLabelText(/which project/i), 'p1');
    await userEvent.type(within(form).getByLabelText(/what is it for/i), 'Check the Level 3 slab');
    await userEvent.click(within(form).getByRole('button', { name: 'Schedule inspection' }));
    await waitFor(() => expect(mutateAsync).toHaveBeenCalled());
    expect(mutateAsync).toHaveBeenCalledWith(expect.objectContaining({ projectId: 'p1', purpose: 'Check the Level 3 slab', startNow: false, scheduledAt: new Date('2026-11-17T09:00').toISOString() }));
    await waitFor(() => expect(mutateAsync).toHaveBeenCalled());
    // A planned inspection is not written on yet, so the person stays where they are.
    expect(push).not.toHaveBeenCalled();
  });

  it('starts on the project that is being shown', async () => {
    render(<CalendarScreen now={NOW} />);
    await userEvent.click(screen.getByRole('button', { name: /^show/i }));
    await userEvent.click(screen.getByRole('checkbox', { name: 'Westlands Tower' }));
    await userEvent.click(screen.getByRole('button', { name: /new inspection on/i }));
    expect(within(screen.getByRole('dialog')).getByLabelText(/which project/i)).toHaveValue('p1');
  });

  it('is not offered to someone who cannot open an inspection', () => {
    session = as(['site_visit:view']);
    render(<CalendarScreen now={NOW} />);
    expect(screen.queryByRole('button', { name: /new inspection/i })).not.toBeInTheDocument();
  });
});
