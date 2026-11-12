import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { EditProjectDialog } from '@/components/admin/EditProjectDialog';
import { ToastProvider } from '@/lib/toast';
import type { Project } from '@/types/api';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const fetchMock = vi.fn();
beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});

const project = { id: 'p1', reference: 'PRJ-2026-001', name: 'Westlands Office Block', description: null, locationText: 'Westlands', lifecyclePhase: 'implementation', status: 'active', plannedStartDate: '2026-03-01', plannedEndDate: '2027-09-30', createdAt: '2026-01-01T00:00:00Z', version: 4 } as Project;
const wrap = (ui: React.ReactNode) => <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><ToastProvider>{ui}</ToastProvider></QueryClientProvider>;
const sentBody = () => JSON.parse(String(fetchMock.mock.calls[0]![1].body)) as Record<string, unknown>;

describe('EditProjectDialog', () => {
  it('shows what the project is now, and says the reference cannot change', () => {
    render(wrap(<EditProjectDialog project={project} onClose={() => {}} />));
    expect(screen.getByLabelText(/^Project name/)).toHaveValue('Westlands Office Block');
    expect(screen.getByText(/reference PRJ-2026-001 cannot be changed/i)).toBeInTheDocument();
  });

  it('sends only what changed, with the version that was edited and the reason', async () => {
    fetchMock.mockResolvedValue(json({ success: true, data: { ...project, name: 'Westlands Tower', version: 5 } }));
    const onClose = vi.fn();
    const user = userEvent.setup();
    render(wrap(<EditProjectDialog project={project} onClose={onClose} />));
    await user.clear(screen.getByLabelText(/^Project name/));
    await user.type(screen.getByLabelText(/^Project name/), 'Westlands Tower');
    await user.type(screen.getByLabelText(/^Why are you changing it/), 'The client renamed the scheme');
    await user.click(screen.getByRole('button', { name: /save changes/i }));
    await vi.waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]![1].method).toBe('PATCH');
    expect(String(fetchMock.mock.calls[0]![0])).toContain('/projects/p1');
    expect(sentBody()).toEqual({ expectedVersion: 4, reason: 'The client renamed the scheme', name: 'Westlands Tower' });
  });

  it('says so, and sends nothing, when nothing changed', async () => {
    const user = userEvent.setup();
    render(wrap(<EditProjectDialog project={project} onClose={() => {}} />));
    await user.click(screen.getByRole('button', { name: /save changes/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/nothing has changed/i);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('will not send an end date that is before the start', async () => {
    const user = userEvent.setup();
    render(wrap(<EditProjectDialog project={project} onClose={() => {}} />));
    await user.clear(screen.getByLabelText(/^Planned end/));
    await user.type(screen.getByLabelText(/^Planned end/), '2026-01-01');
    await user.click(screen.getByRole('button', { name: /save changes/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/before the start date/i);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('clears a detail that was emptied', async () => {
    fetchMock.mockResolvedValue(json({ success: true, data: { ...project, locationText: null, version: 5 } }));
    const user = userEvent.setup();
    render(wrap(<EditProjectDialog project={project} onClose={() => {}} />));
    await user.clear(screen.getByLabelText(/^Location/));
    await user.click(screen.getByRole('button', { name: /save changes/i }));
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(sentBody()).toEqual({ expectedVersion: 4, locationText: null });
  });

  it('keeps the form, with everything typed, when someone else changed the project first', async () => {
    fetchMock.mockResolvedValue(json({ success: false, error: { code: 'CONFLICT', message: 'The project was changed by someone else. Reload and try again.', details: [] } }, 409));
    const onClose = vi.fn();
    const user = userEvent.setup();
    render(wrap(<EditProjectDialog project={project} onClose={onClose} />));
    await user.type(screen.getByLabelText(/^Project name/), ' II');
    await user.click(screen.getByRole('button', { name: /save changes/i }));
    expect(await screen.findByText(/changed by someone else/i)).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByLabelText(/^Project name/)).toHaveValue('Westlands Office Block II');
  });
});
