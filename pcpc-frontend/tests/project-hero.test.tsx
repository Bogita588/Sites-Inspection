import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { ProjectHero, type ProjectHeroProps } from '@/components/projects/ProjectHero';
import { phaseSince, timelineState } from '@/lib/project-hero';
import type { PhaseHistoryEntry } from '@/types/api';

const base: ProjectHeroProps = {
  reference: 'MF-55-26',
  name: 'Githumu Hospital',
  location: "Githumu · Murang'a County",
  description: 'Building new ward blocks',
  phase: 'design_stage',
  since: { date: '2026-11-03', days: 12 },
  clientName: 'Demo Client Ltd',
  clientPhase: '10',
  budget: '53000000',
  projectManager: 'Peter Mwangi',
  start: '2026-11-01',
  end: '2026-11-30',
  today: '2026-11-15',
  roleLabel: 'Consultant',
};

const entry = (over: Partial<PhaseHistoryEntry>): PhaseHistoryEntry => ({ id: 'e', fromPhase: null, toPhase: 'design_stage', effectiveDate: '2026-11-03', note: null, changedByName: null, recordedAt: '2026-11-03T08:00:00Z', ...over });

describe('the project hero', () => {
  it('shows the name, the Project ID, the phase and how long it has been there', () => {
    render(<ProjectHero {...base} />);
    expect(screen.getByRole('heading', { name: 'Githumu Hospital' })).toBeInTheDocument();
    expect(screen.getByText('MF-55-26')).toBeInTheDocument();
    expect(screen.getByText('Design Stage')).toBeInTheDocument();
    expect(screen.getByText(/since 3 Nov 2026 · 12 days/)).toBeInTheDocument();
  });

  it('shows the client with its phase, the dates with the day of the period, the budget, the manager and your role', () => {
    render(<ProjectHero {...base} />);
    expect(screen.getByText('Demo Client Ltd')).toBeInTheDocument();
    expect(screen.getByText('Phase 10')).toBeInTheDocument();
    expect(screen.getByText('Day 15 of 30')).toBeInTheDocument();
    expect(screen.getByRole('progressbar', { name: 'Planned period elapsed' })).toHaveAttribute('aria-valuenow', '50');
    expect(screen.getByText(/53,000,000/)).toBeInTheDocument();
    expect(screen.getByText('Peter Mwangi')).toBeInTheDocument();
    expect(screen.getByText('Consultant')).toBeInTheDocument();
  });

  it('leaves out what the person may not see: no budget, no manager, no phase history', () => {
    render(<ProjectHero {...base} budget={null} projectManager={null} since={null} />);
    expect(screen.queryByText('Budget')).not.toBeInTheDocument();
    expect(screen.queryByText('Project manager')).not.toBeInTheDocument();
    expect(screen.queryByText(/since /)).not.toBeInTheDocument();
  });

  it('offers Change phase only when it is allowed, and calls it', async () => {
    const change = vi.fn();
    const { rerender } = render(<ProjectHero {...base} />);
    expect(screen.queryByRole('button', { name: 'Change phase' })).not.toBeInTheDocument();
    rerender(<ProjectHero {...base} onChangePhase={change} />);
    await userEvent.click(screen.getByRole('button', { name: 'Change phase' }));
    expect(change).toHaveBeenCalledTimes(1);
  });

  it('offers New inspection only when the person may open one, and calls it', async () => {
    const open = vi.fn();
    const { rerender } = render(<ProjectHero {...base} />);
    expect(screen.queryByRole('button', { name: 'New inspection' })).not.toBeInTheDocument();
    rerender(<ProjectHero {...base} onNewInspection={open} />);
    await userEvent.click(screen.getByRole('button', { name: 'New inspection' }));
    expect(open).toHaveBeenCalledTimes(1);
  });

  it('says so when no dates are set, and describes dates before and after the period', () => {
    const { rerender } = render(<ProjectHero {...base} start={null} end={null} />);
    expect(screen.getByText('Dates not set')).toBeInTheDocument();
    rerender(<ProjectHero {...base} today="2026-10-25" />);
    expect(screen.getByText('Starts in 7 days')).toBeInTheDocument();
    rerender(<ProjectHero {...base} today="2026-12-02" />);
    expect(screen.getByText('Planned finish passed 2 days ago')).toBeInTheDocument();
    expect(within(screen.getByLabelText('Project summary')).queryByRole('progressbar')).not.toBeInTheDocument();
  });
});

describe('phase since and the timeline', () => {
  it('uses the latest time the project entered its current phase, and nothing without a history', () => {
    const history = [entry({ id: 'a', toPhase: 'on_hold', effectiveDate: '2026-11-01' }), entry({ id: 'b', toPhase: 'design_stage', effectiveDate: '2026-11-05' }), entry({ id: 'c', toPhase: 'design_stage', effectiveDate: '2026-10-01' })];
    expect(phaseSince(history, 'design_stage', '2026-11-15')).toEqual({ date: '2026-11-05', days: 10 });
    expect(phaseSince(undefined, 'design_stage', '2026-11-15')).toBeNull();
    expect(phaseSince(history, 'closed', '2026-11-15')).toBeNull();
  });

  it('places today in the planned period', () => {
    expect(timelineState('2026-11-01', '2026-11-30', '2026-11-01')).toEqual({ kind: 'running', day: 1, of: 30, percent: 3 });
    expect(timelineState('2026-11-01', '2026-11-30', '2026-11-30')).toMatchObject({ kind: 'running', day: 30, percent: 100 });
    expect(timelineState('2026-11-01', null, '2026-11-10')).toEqual({ kind: 'none' });
    expect(timelineState('2026-11-30', '2026-11-01', '2026-11-10')).toEqual({ kind: 'none' });
  });
});
