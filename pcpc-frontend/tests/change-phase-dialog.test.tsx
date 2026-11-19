import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ChangePhaseDialog, noteRequired, phaseBeforeHold, todayInNairobi } from '@/components/projects/ChangePhaseDialog';
import { PhaseHistory } from '@/components/projects/PhaseHistory';
import { notificationHref } from '@/components/shell/NotificationBell';
import { ToastProvider } from '@/lib/toast';
import type { ApiNotification, PhaseHistoryEntry, Project } from '@/types/api';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const fetchMock = vi.fn();
beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});

const project = (lifecyclePhase: Project['lifecyclePhase']) => ({ id: 'p1', reference: 'MF-02-24', name: 'School 2', lifecyclePhase, status: 'active', version: 7 }) as Project;
const entry = (over: Partial<PhaseHistoryEntry>): PhaseHistoryEntry => ({ id: 'h', fromPhase: null, toPhase: 'tendering', effectiveDate: '2026-03-01', note: null, changedByName: 'Grace', recordedAt: '2026-03-01T08:00:00Z', ...over });
const wrap = (ui: React.ReactNode) => <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><ToastProvider>{ui}</ToastProvider></QueryClientProvider>;
const sentBody = () => JSON.parse(String(fetchMock.mock.calls[0]![1].body)) as Record<string, unknown>;

describe('the rules', () => {
  it('want a note to put a project on hold or to reopen a closed one, and for nothing else', () => {
    expect(noteRequired('in_progress', 'on_hold')).toBe(true);
    expect(noteRequired('closed', 'in_progress')).toBe(true);
    expect(noteRequired('tendering', 'in_progress')).toBe(false);
  });

  it('remember the phase a project was in before it was put on hold', () => {
    expect(phaseBeforeHold([entry({}), entry({ fromPhase: 'tendering', toPhase: 'on_hold' })])).toBe('tendering');
    expect(phaseBeforeHold([entry({}), entry({ fromPhase: 'tendering', toPhase: 'in_progress' })])).toBeNull();
    expect(phaseBeforeHold(undefined)).toBeNull();
  });
});

describe('the Change phase dialog', () => {
  it('offers every phase but the current one, in the project\'s own words', () => {
    render(wrap(<ChangePhaseDialog project={project('in_progress')} history={[]} onClose={() => {}} />));
    const options = within(screen.getByLabelText(/New phase/)).getAllByRole('option').map((o) => o.textContent);
    expect(options).toEqual(['Choose the phase', 'Design Stage', 'DR Submitted', 'Tendering', 'Pending TER', 'Re-Tendering', 'Pending TER Approval', 'Completed', 'Closed', 'On Hold']);
  });

  it('sends the version it was opened on, the day it began and the note', async () => {
    fetchMock.mockResolvedValue(json({ success: true, data: { id: 'p1', lifecyclePhase: 'in_progress', version: 8 } }));
    const onClose = vi.fn();
    render(wrap(<ChangePhaseDialog project={project('tendering')} history={[]} onClose={onClose} />));
    await userEvent.selectOptions(screen.getByLabelText(/New phase/), 'in_progress');
    await userEvent.type(screen.getByLabelText(/Note/), 'Contractor on site');
    await userEvent.click(screen.getByRole('button', { name: 'Change phase' }));
    expect(fetchMock.mock.calls[0]![0]).toContain('/projects/p1/phase');
    expect(sentBody()).toEqual({ expectedVersion: 7, toPhase: 'in_progress', effectiveDate: todayInNairobi(), note: 'Contractor on site' });
    expect(onClose).toHaveBeenCalled();
  });

  it('will not send without a phase, or without a reason for On Hold', async () => {
    render(wrap(<ChangePhaseDialog project={project('in_progress')} history={[]} onClose={() => {}} />));
    await userEvent.click(screen.getByRole('button', { name: 'Change phase' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Choose the new phase');
    await userEvent.selectOptions(screen.getByLabelText(/New phase/), 'on_hold');
    await userEvent.click(screen.getByRole('button', { name: 'Change phase' }));
    expect(screen.getByRole('alert')).toHaveTextContent(/put on hold/i);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('starts a resume on the phase the project came from', () => {
    render(wrap(<ChangePhaseDialog project={project('on_hold')} history={[entry({}), entry({ fromPhase: 'in_progress', toPhase: 'on_hold' })]} onClose={() => {}} />));
    expect(screen.getByLabelText(/Resume in/)).toHaveValue('in_progress');
  });

  it('starts on the phase the system suggested', () => {
    render(wrap(<ChangePhaseDialog project={project('tendering')} history={[]} suggested="in_progress" onClose={() => {}} />));
    expect(screen.getByLabelText(/New phase/)).toHaveValue('in_progress');
  });

  it('asks why when a closed project is reopened', async () => {
    render(wrap(<ChangePhaseDialog project={project('closed')} history={[]} onClose={() => {}} />));
    await userEvent.selectOptions(screen.getByLabelText(/New phase/), 'completed');
    await userEvent.click(screen.getByRole('button', { name: 'Change phase' }));
    expect(screen.getByRole('alert')).toHaveTextContent(/reopened/i);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('the phase history', () => {
  it('lists the newest phase first, with the day it began, the note and who recorded it', () => {
    render(<PhaseHistory entries={[entry({}), entry({ id: 'h2', fromPhase: 'tendering', toPhase: 'on_hold', effectiveDate: '2026-05-04', note: 'Funds delayed', changedByName: 'Peter' })]} />);
    const items = screen.getAllByRole('listitem');
    expect(items[0]).toHaveTextContent('On Hold');
    expect(items[0]).toHaveTextContent('from Tendering');
    expect(items[0]).toHaveTextContent('Funds delayed');
    expect(items[0]).toHaveTextContent('Recorded by Peter');
    expect(items[1]).toHaveTextContent('Tendering');
  });
});

describe('the bell', () => {
  it('opens the project itself for a project update', () => {
    const item = { entityType: 'project', entityId: 'p1', projectId: 'p1', projectSlug: 'school-2', event: 'project.phase_changed' } as ApiNotification;
    expect(notificationHref(item, true)).toBe('/projects/school-2');
  });
});
