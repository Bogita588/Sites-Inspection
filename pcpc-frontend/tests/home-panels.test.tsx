import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { AttentionPanel } from '@/components/home/AttentionPanel';
import { ProjectsPanel } from '@/components/home/ProjectsPanel';
import { SchedulePanel } from '@/components/home/SchedulePanel';
import type { ApiOverviewInspection, ApiOverviewProject, Project } from '@/types/api';

vi.setConfig({ testTimeout: 30_000 });
const user = () => userEvent.setup({ delay: null });

const project = (id: string, name: string, over: Partial<Project> = {}): Project =>
  ({ id, reference: `PRJ-000${id}`, name, locationText: `${name} site, Karen`, lifecyclePhase: 'in_progress', status: 'active', plannedStartDate: '2026-01-10', plannedEndDate: '2027-06-30', ...over }) as Project;
const PROJECTS = [project('1', 'Karen Villas'), project('2', 'Westlands Tower', { locationText: null })];
const COUNTS: ApiOverviewProject[] = [
  { projectId: '1', role: 'project_manager', organisationRole: 'consultant', openInspections: 2, awaitingYou: 3 },
  { projectId: '2', role: 'consultant', organisationRole: 'consultant', openInspections: 0, awaitingYou: 0 },
];
const roleOn = (p: Project) => (p.id === '1' ? 'Project manager' : 'Consultant');

const panel = (over: Partial<React.ComponentProps<typeof ProjectsPanel>> = {}) =>
  render(<ProjectsPanel projects={PROJECTS} loading={false} failed={false} onRetry={vi.fn()} counts={COUNTS} roleOn={roleOn} {...over} />);

describe('the projects panel on the first page', () => {
  it('holds one card for each project, each going to that project\'s dashboard', () => {
    panel();
    const cards = within(screen.getByRole('region', { name: /project cards/i })).getAllByRole('link');
    expect(cards.map((card) => card.getAttribute('href'))).toEqual(['/projects/1', '/projects/2']);
    expect(screen.getByText('Karen Villas')).toBeInTheDocument();
    expect(screen.getByText('PRJ-0001')).toBeInTheDocument();
  });

  it('scrolls on its own from a laptop up, and flows with the page on a phone so there is only one scroll', () => {
    panel();
    const area = screen.getByRole('region', { name: /project cards/i });
    expect(area.className).toMatch(/lg:overflow-y-auto/);
    expect(area.className).toMatch(/lg:max-h-\[54dvh\]/);
    expect(area.className).not.toMatch(/(^| )overflow-y-auto/);
  });

  it('shows the compact card first, and more on each card after "Show details": location, role and dates', async () => {
    panel();
    expect(screen.queryByText('Karen Villas site, Karen')).toBeNull();
    expect(screen.queryByText('Project manager')).toBeNull();
    const toggle = screen.getByRole('button', { name: /show details/i });
    expect(toggle).toHaveAttribute('aria-pressed', 'false');
    await user().click(toggle);
    expect(screen.getByRole('button', { name: /show less/i })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText('Karen Villas site, Karen')).toBeInTheDocument();
    expect(screen.getByText('No location given')).toBeInTheDocument();
    expect(screen.getByText('Project manager')).toBeInTheDocument();
    expect(screen.getByText('Consultant')).toBeInTheDocument();
    expect(screen.queryByText('Active')).not.toBeInTheDocument();
    expect(screen.getAllByText(/10 jan 2026|2026/i).length).toBeGreaterThan(0);
    await user().click(screen.getByRole('button', { name: /show less/i }));
    expect(screen.queryByText('Karen Villas site, Karen')).toBeNull();
  });

  it('flags what is open and what is waiting on the person, and nothing when there is none', () => {
    panel();
    expect(screen.getByText('2 open inspections')).toBeInTheDocument();
    expect(screen.getByText('3 waiting on you')).toBeInTheDocument();
    const second = screen.getByText('Westlands Tower').closest('a')!;
    expect(within(second).queryByText(/open inspection|waiting on you/i)).toBeNull();
  });

  it('says "1 open inspection" in the singular', () => {
    panel({ counts: [{ ...COUNTS[0]!, openInspections: 1 }] });
    expect(screen.getByText('1 open inspection')).toBeInTheDocument();
  });

  it('offers New project and New site inspection only when the person may do them', async () => {
    const onNewProject = vi.fn();
    const onNewInspection = vi.fn();
    const first = panel({ onNewProject, onNewInspection });
    await user().click(screen.getByRole('button', { name: /new project/i }));
    await user().click(screen.getByRole('button', { name: /new site inspection/i }));
    expect(onNewProject).toHaveBeenCalledTimes(1);
    expect(onNewInspection).toHaveBeenCalledTimes(1);
    first.unmount();
    panel();
    expect(screen.queryByRole('button', { name: /new project/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /new site inspection/i })).toBeNull();
  });

  it('finds a project by name, reference or place, and says so when none matches', async () => {
    panel();
    const search = screen.getByRole('searchbox', { name: /search projects/i });
    await user().type(search, 'westlands');
    expect(screen.queryByText('Karen Villas')).toBeNull();
    expect(screen.getByText('Westlands Tower')).toBeInTheDocument();
    await user().clear(search);
    await user().type(search, 'PRJ-0001');
    expect(screen.getByText('Karen Villas')).toBeInTheDocument();
    expect(screen.queryByText('Westlands Tower')).toBeNull();
    await user().clear(search);
    await user().type(search, 'zzzz');
    expect(screen.getByText(/no project matches/i)).toBeInTheDocument();
  });

  it('can carry other cards in the same area', () => {
    panel({ children: <li>An extra card</li> });
    expect(screen.getByText('An extra card')).toBeInTheDocument();
  });

  it('says what to do when there are no projects, according to who is looking', () => {
    const first = panel({ projects: [], onNewProject: vi.fn() });
    expect(screen.getByText(/start the first one with new project/i)).toBeInTheDocument();
    first.unmount();
    panel({ projects: [] });
    expect(screen.getByText(/ask an administrator to add you/i)).toBeInTheDocument();
  });

  it('can be retried when the projects could not be loaded', async () => {
    const onRetry = vi.fn();
    panel({ projects: undefined, failed: true, onRetry });
    await user().click(screen.getByRole('button', { name: /try again/i }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});

describe('the schedule on the first page', () => {
  const NOW = new Date(2026, 10, 12, 10, 0, 0);
  const at = (offset: number, hour = 9) => new Date(2026, 10, 12 + offset, hour, 0, 0).toISOString();
  const row = (id: string, purpose: string, scheduledAt: string | null, over: Partial<ApiOverviewInspection> = {}): ApiOverviewInspection => ({
    id, projectId: '1', projectName: 'Karen Villas', projectReference: 'PRJ-0001', reference: `SV-000${id}`, visitType: 'routine', status: 'open', purpose, locationText: 'Level 3',
    scheduledAt, createdAt: '2026-11-01T08:00:00Z', ...over,
  });
  const ROWS = [row('1', 'Undated walk-round', null), row('2', 'Pre-pour check', at(0, 14)), row('3', 'Slab review', at(4)), row('4', 'Missed inspection', at(-2))];

  it('flags today\'s inspection as TODAY with its time, apart from the rest', () => {
    render(<SchedulePanel inspections={ROWS} now={NOW} />);
    const today = screen.getByText('Pre-pour check').closest('a')!;
    expect(within(today).getByText(/^today /i)).toBeInTheDocument();
    expect(within(today).getByText(/^today /i).className).toMatch(/bg-attention/);
    for (const text of ['Undated walk-round', 'Slab review', 'Missed inspection']) expect(within(screen.getByText(text).closest('a')!).queryByText(/^today /i)).toBeNull();
  });

  it('has a button that opens the calendar', () => {
    render(<SchedulePanel inspections={[]} now={NOW} />);
    expect(screen.getByRole('link', { name: /open calendar/i })).toHaveAttribute('href', '/calendar');
  });

  it('flags the others by what they are: scheduled with a date, open with none, and "was" when still open after the day', () => {
    render(<SchedulePanel inspections={ROWS} now={NOW} />);
    expect(within(screen.getByText('Slab review').closest('a')!).getByText(/^scheduled 16 nov/i)).toBeInTheDocument();
    expect(within(screen.getByText('Undated walk-round').closest('a')!).getByText(/^open$/i)).toBeInTheDocument();
    expect(within(screen.getByText('Missed inspection').closest('a')!).getByText(/^was 10 nov/i)).toBeInTheDocument();
  });

  it('lists today first, then what is overdue, then what is coming, then the undated', () => {
    render(<SchedulePanel inspections={ROWS} now={NOW} />);
    const order = within(screen.getByRole('list')).getAllByRole('link').map((link) => link.textContent!.match(/Pre-pour check|Missed inspection|Slab review|Undated walk-round/)![0]);
    expect(order).toEqual(['Pre-pour check', 'Missed inspection', 'Slab review', 'Undated walk-round']);
  });

  it('summarises with counts, and says how many are overdue', () => {
    render(<SchedulePanel inspections={ROWS} now={NOW} />);
    for (const label of ['All open (4)', 'Today (1)', 'Scheduled (3)', 'No date (1)']) expect(screen.getByRole('button', { name: label })).toBeInTheDocument();
    expect(screen.getByText(/1 still open after the day they were scheduled/i)).toBeInTheDocument();
  });

  it('filters by the chips', async () => {
    render(<SchedulePanel inspections={ROWS} now={NOW} />);
    await user().click(screen.getByRole('button', { name: 'Today (1)' }));
    expect(screen.queryByText('Slab review')).toBeNull();
    expect(screen.getByText('Pre-pour check')).toBeInTheDocument();
    await user().click(screen.getByRole('button', { name: 'No date (1)' }));
    expect(screen.getByText('Undated walk-round')).toBeInTheDocument();
    expect(screen.queryByText('Pre-pour check')).toBeNull();
    await user().click(screen.getByRole('button', { name: 'All open (4)' }));
    expect(screen.getByText('Slab review')).toBeInTheDocument();
  });

  it('says so when a filter matches nothing', async () => {
    render(<SchedulePanel inspections={[row('1', 'Undated walk-round', null)]} now={NOW} />);
    await user().click(screen.getByRole('button', { name: 'Today (0)' }));
    expect(screen.getByText(/no inspections match this filter/i)).toBeInTheDocument();
  });

  it('takes each row to that inspection\'s SIM page, and shows its project and place', () => {
    render(<SchedulePanel inspections={ROWS} now={NOW} />);
    const link = screen.getByText('Slab review').closest('a')!;
    expect(link).toHaveAttribute('href', '/projects/1/sim/3');
    expect(link).toHaveTextContent('Karen Villas (PRJ-0001)');
    expect(link).toHaveTextContent('Level 3');
  });

  it('says when nothing is open', () => {
    render(<SchedulePanel inspections={[]} now={NOW} />);
    expect(screen.getByText(/nothing is open/i)).toBeInTheDocument();
  });
});

describe('what is waiting on the person', () => {
  it('lists each project with something waiting, the busiest first, each going to where it is done', () => {
    const counts: ApiOverviewProject[] = [
      { projectId: '2', role: 'clerk_of_works', organisationRole: 'client', openInspections: 0, awaitingYou: 1 },
      { projectId: '1', role: 'contractor_representative', organisationRole: 'contractor', openInspections: 0, awaitingYou: 4 },
      { projectId: '3', role: 'consultant', organisationRole: 'consultant', openInspections: 0, awaitingYou: 0 },
    ];
    render(<AttentionPanel projects={PROJECTS} counts={counts} />);
    const links = screen.getAllByRole('link');
    expect(links.map((link) => link.getAttribute('href'))).toEqual(['/projects/1/sim/follow-up', '/projects/2/sim/follow-up']);
    expect(links[0]).toHaveTextContent('4 items waiting');
    expect(links[1]).toHaveTextContent('1 item waiting')
    expect(screen.getByText('5 items need your action, across 2 projects.')).toBeInTheDocument();
    expect(links[0]).toHaveTextContent('Karen Villas');
  });

  it('says so when nothing is waiting', () => {
    render(<AttentionPanel projects={PROJECTS} counts={COUNTS.map((entry) => ({ ...entry, awaitingYou: 0 }))} />);
    expect(screen.getByText(/nothing is waiting on you/i)).toBeInTheDocument();
  });
});
