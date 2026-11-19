import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { NewProjectDialog } from '@/components/admin/NewProjectDialog';
import { ToastProvider } from '@/lib/toast';

// A slow computer (a dev server running in another window, say) must never turn into a false failure.
vi.setConfig({ testTimeout: 30_000 });

const push = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push, replace: vi.fn() }) }));

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const fetchMock = vi.fn();
const fill = (element: HTMLElement, value: string) => fireEvent.change(element, { target: { value } });

const ORGANISATIONS = [
  { id: 'o-plg', name: 'PLENG', type: 'pleng' },
  { id: 'o-mf', name: 'Mpesa Foundation', type: 'client' },
  { id: 'o-bc', name: 'BuildCo', type: 'contractor' },
];
const USERS = [
  { id: 'u-pat', fullName: 'Pat Manager', organisationId: 'o-plg', status: 'active' },
  { id: 'u-off', fullName: 'Switched Off', organisationId: 'o-plg', status: 'disabled' },
  { id: 'u-ben', fullName: 'Ben Builder', organisationId: 'o-bc', status: 'active' },
];

beforeEach(() => {
  push.mockReset();
  fetchMock.mockReset();
  fetchMock.mockImplementation(async (url: string, init?: { method?: string }) => {
    const path = String(url);
    if (path.includes('/organisations')) return json({ success: true, data: ORGANISATIONS, meta: {} });
    if (path.includes('/users')) return json({ success: true, data: USERS, meta: {} });
    if (path.includes('/projects') && init?.method === 'POST') return json({ success: true, data: { id: 'new-id', slug: 'mf-school', reference: 'MF-02-24', name: 'MF School' } }, 201);
    return json({ success: true, data: [], meta: {} });
  });
  vi.stubGlobal('fetch', fetchMock);
});

const open = () => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><ToastProvider><NewProjectDialog onClose={() => {}} /></ToastProvider></QueryClientProvider>);
const projectPosts = () => fetchMock.mock.calls.filter(([url, init]) => String(url).endsWith('/projects') && init?.method === 'POST');

async function fillRequired() {
  fill(screen.getByLabelText(/^Project ID/), ' mf-02-24 ');
  fill(screen.getByLabelText(/^Project name/), 'MF School');
  await screen.findByRole('option', { name: 'Mpesa Foundation' });
  fill(screen.getByLabelText('Client organisation'), 'o-mf');
  await screen.findByRole('option', { name: 'Pat Manager' });
  fill(screen.getByLabelText(/^Project manager/), 'u-pat');
}

describe('the new project form', () => {
  it('asks for the Project ID, the client and the project manager, and keeps Create off until they are filled', async () => {
    open();
    expect(screen.getByLabelText(/^Project ID/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /create project/i })).toBeDisabled();
    await fillRequired();
    expect(screen.getByRole('button', { name: /create project/i })).toBeEnabled();
  });

  it('offers only client organisations as the client, and only active PLENG people as the project manager', async () => {
    open();
    await screen.findByRole('option', { name: 'Mpesa Foundation' });
    expect(within(screen.getByLabelText('Client organisation')).queryByRole('option', { name: 'BuildCo' })).toBeNull();
    await screen.findByRole('option', { name: 'Pat Manager' });
    expect(screen.queryByRole('option', { name: 'Switched Off' })).toBeNull();
    expect(screen.queryByRole('option', { name: 'Ben Builder' })).toBeNull();
  });

  it('offers the ten phases, with Closed after Completed, and the 47 counties', async () => {
    open();
    const phases = within(screen.getByLabelText(/^Phase/)).getAllByRole('option').map((option) => option.textContent);
    expect(phases).toEqual(['Design Stage', 'DR Submitted', 'Tendering', 'Pending TER', 'Re-Tendering', 'Pending TER Approval', 'In Progress', 'Completed', 'Closed', 'On Hold']);
    expect(within(screen.getByLabelText(/^County/)).getAllByRole('option')).toHaveLength(48); // "Not set" and the 47 counties
  });

  it('sends the Project ID in capitals with the client, the manager and the other details', async () => {
    const user = userEvent.setup({ delay: null });
    open();
    await fillRequired();
    fill(screen.getByLabelText(/^County/), 'Kisumu');
    fill(screen.getByLabelText(/^Client phase/), '10');
    fill(screen.getByLabelText(/^Budget/), '1,500,000.50');
    await user.click(screen.getByRole('button', { name: /create project/i }));
    await vi.waitFor(() => expect(projectPosts()).toHaveLength(1));
    expect(JSON.parse(String(projectPosts()[0]![1].body))).toMatchObject({
      reference: 'MF-02-24', name: 'MF School', clientOrganisationId: 'o-mf', projectManagerUserId: 'u-pat', county: 'Kisumu', clientPhase: '10', budget: 1500000.5, lifecyclePhase: 'design_stage',
    });
  });

  it('tells the Project Lead the manager will build the team, instead of showing a team picker they cannot use', async () => {
    const user = userEvent.setup({ delay: null });
    open();
    await fillRequired();
    await user.click(screen.getByRole('button', { name: /create project/i }));
    expect(await screen.findByText(/will now build the team/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /open project/i }));
    expect(push).toHaveBeenCalledWith('/projects/mf-school');
  });

  it('keeps the form and what was typed when the Project ID is already used', async () => {
    fetchMock.mockImplementation(async (url: string, init?: { method?: string }) => {
      const path = String(url);
      if (path.includes('/organisations')) return json({ success: true, data: ORGANISATIONS, meta: {} });
      if (path.includes('/users')) return json({ success: true, data: USERS, meta: {} });
      if (init?.method === 'POST') return json({ success: false, error: { code: 'CONFLICT', message: 'The Project ID MF-02-24 is already used by another project', details: [] } }, 409);
      return json({ success: true, data: [], meta: {} });
    });
    const user = userEvent.setup({ delay: null });
    open();
    await fillRequired();
    await user.click(screen.getByRole('button', { name: /create project/i }));
    expect(await screen.findByText(/already used by another project/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/^Project name/)).toHaveValue('MF School');
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('will not send an odd Project ID, a bad budget or an end date before the start', async () => {
    const user = userEvent.setup({ delay: null });
    open();
    await fillRequired();
    fill(screen.getByLabelText(/^Project ID/), 'MF<02>');
    await user.click(screen.getByRole('button', { name: /create project/i }));
    expect(screen.getByRole('button', { name: /create project/i })).toBeDisabled();
    fill(screen.getByLabelText(/^Project ID/), 'MF-02-24');
    fill(screen.getByLabelText(/^Budget/), '-5');
    await user.click(screen.getByRole('button', { name: /create project/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/budget/i);
    fill(screen.getByLabelText(/^Budget/), '');
    fill(screen.getByLabelText(/^Planned start/), '2026-12-10');
    fill(screen.getByLabelText(/^Planned end/), '2026-12-01');
    await user.click(screen.getByRole('button', { name: /create project/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/before the start date/i);
    expect(projectPosts()).toHaveLength(0);
  });

  it('offers only contractor organisations as the contractor, and lets the form be created without one', async () => {
    open();
    await fillRequired();
    const contractor = screen.getByLabelText('Contractor organisation');
    expect(within(contractor).getAllByRole('option').map((option) => option.textContent)).toEqual(['Choose the contractor (optional)', 'BuildCo']);
    await userEvent.click(screen.getByRole('button', { name: /create project/i }));
    expect(JSON.parse(String(projectPosts()[0]![1].body))).not.toHaveProperty('contractorOrganisationId');
  });

  it('sends the contractor that was chosen', async () => {
    open();
    await fillRequired();
    await screen.findByRole('option', { name: 'BuildCo' });
    fill(screen.getByLabelText('Contractor organisation'), 'o-bc');
    await userEvent.click(screen.getByRole('button', { name: /create project/i }));
    expect(JSON.parse(String(projectPosts()[0]![1].body))).toMatchObject({ clientOrganisationId: 'o-mf', contractorOrganisationId: 'o-bc' });
  });

  it('adds a contractor that is not listed, as a contractor, and chooses it', async () => {
    fetchMock.mockImplementation(async (url: string, init?: { method?: string; body?: string }) => {
      const path = String(url);
      if (path.includes('/organisations') && init?.method === 'POST') return json({ success: true, data: { id: 'o-new', name: 'Fresh Builders', type: 'contractor' } }, 201);
      if (path.includes('/organisations')) return json({ success: true, data: ORGANISATIONS, meta: {} });
      if (path.includes('/users')) return json({ success: true, data: USERS, meta: {} });
      return json({ success: true, data: [], meta: {} });
    });
    open();
    await userEvent.click(await screen.findByRole('button', { name: /contractor not listed/i }));
    await userEvent.type(screen.getByPlaceholderText('Contractor organisation name'), 'Fresh Builders');
    await userEvent.click(screen.getByRole('button', { name: 'Save contractor' }));
    const created = fetchMock.mock.calls.find(([url, init]) => String(url).includes('/organisations') && init?.method === 'POST')!;
    expect(JSON.parse(String(created[1].body))).toEqual({ name: 'Fresh Builders', type: 'contractor' });
  });
});
