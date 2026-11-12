import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { AddProjectOrganisationDialog } from '@/components/admin/AddProjectOrganisationDialog';
import { ToastProvider } from '@/lib/toast';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const fetchMock = vi.fn();
beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});

const ORGS = [
  { id: 'o-plenge', name: 'Plenge Consult', type: 'pleng' },
  { id: 'o-kijani', name: 'Kijani Builders', type: 'contractor' },
  { id: 'o-savannah', name: 'Savannah Developments', type: 'client' },
  { id: 'o-attached', name: 'Already On It Ltd', type: 'client' },
];
const wrap = (ui: React.ReactNode) => <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><ToastProvider>{ui}</ToastProvider></QueryClientProvider>;
const calls = () => fetchMock.mock.calls.map(([url, init]) => `${init?.method ?? 'GET'} ${String(url).replace(/^.*\/api\/v1/, '')}`);
const bodyOf = (index: number) => JSON.parse(String(fetchMock.mock.calls[index]![1].body)) as Record<string, unknown>;

/** The list always answers; everything else answers as the test says. */
function server(handlers: Record<string, () => Response> = {}) {
  fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
    const key = `${init?.method ?? 'GET'} ${String(url).replace(/^.*\/api\/v1/, '').split('?')[0]}`;
    if (key === 'GET /organisations') return json({ success: true, data: ORGS });
    return (handlers[key] ?? (() => json({ success: true, data: {} }, 201)))();
  });
}

function setup(over: { mayCreate?: boolean; isAdministrator?: boolean } = {}) {
  const onClose = vi.fn();
  render(wrap(<AddProjectOrganisationDialog projectId="p1" attachedOrganisationIds={['o-attached']} mayCreate={over.mayCreate ?? true} isAdministrator={over.isAdministrator ?? false} onClose={onClose} />));
  return { onClose, user: userEvent.setup() };
}

describe('choosing an organisation from the list', () => {
  it('groups them by kind, and leaves out the ones already on the project', async () => {
    server();
    setup();
    const select = await screen.findByLabelText(/^Organisation \*/);
    await vi.waitFor(() => expect(within(select).getAllByRole('option').length).toBeGreaterThan(1));
    const groups = within(select).getAllByRole('group').map((group) => group.getAttribute('label'));
    expect(groups).toEqual(['Clients', 'Contractors', 'PLENGs']);
    expect(within(select).queryByRole('option', { name: 'Already On It Ltd' })).toBeNull();
    expect(within(select).getByRole('option', { name: 'Savannah Developments' })).toBeInTheDocument();
  });

  it('starts the role from the kind of organisation, and puts it on the project', async () => {
    server();
    const { onClose, user } = setup();
    const select = await screen.findByLabelText(/^Organisation \*/);
    await vi.waitFor(() => expect(within(select).getAllByRole('option').length).toBeGreaterThan(1));
    await user.selectOptions(select, 'o-savannah');
    expect(screen.getByLabelText(/^Its role on this project/)).toHaveDisplayValue('Client');
    await user.click(screen.getByRole('button', { name: /^add organisation$/i }));
    await vi.waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(calls()).toContain('POST /projects/p1/organisations');
    expect(bodyOf(fetchMock.mock.calls.findIndex(([url]) => String(url).endsWith('/projects/p1/organisations')))).toEqual({ organisationId: 'o-savannah', projectRole: 'client' });
  });
});

describe('adding a new organisation while setting up a project', () => {
  it('is offered to a project manager, and not to anyone else', async () => {
    server();
    setup({ mayCreate: true });
    expect(await screen.findByRole('button', { name: /add a new one/i })).toBeInTheDocument();
  });

  it('is not offered to someone who may not create organisations', async () => {
    server();
    setup({ mayCreate: false });
    await screen.findByLabelText(/^Organisation \*/);
    expect(screen.queryByRole('button', { name: /add a new one/i })).toBeNull();
  });

  it('creates it once, then puts it on the project with the role that suits its kind', async () => {
    server({ 'POST /organisations': () => json({ success: true, data: { id: 'o-new', name: 'Mara Holdings', type: 'client' } }, 201) });
    const { onClose, user } = setup();
    await user.click(await screen.findByRole('button', { name: /add a new one/i }));
    await user.type(screen.getByLabelText(/^Organisation name/), 'Mara Holdings');
    expect(screen.getByLabelText(/^What kind of organisation/)).toHaveDisplayValue('Client');
    await user.click(screen.getByRole('button', { name: /create and add/i }));
    await vi.waitFor(() => expect(onClose).toHaveBeenCalled());
    const made = calls().findIndex((call) => call === 'POST /organisations');
    expect(bodyOf(made)).toEqual({ name: 'Mara Holdings', type: 'client' });
    const attached = calls().findIndex((call) => call === 'POST /projects/p1/organisations');
    expect(made).toBeLessThan(attached);
    expect(bodyOf(attached)).toEqual({ organisationId: 'o-new', projectRole: 'client' });
  });

  it('offers client, contractor and other, but not PLENG, to a project manager; PLENG too to an administrator', async () => {
    server();
    const manager = setup();
    await manager.user.click(await screen.findByRole('button', { name: /add a new one/i }));
    const kinds = within(screen.getByLabelText(/^What kind of organisation/)).getAllByRole('option').map((option) => option.textContent);
    expect(kinds).toEqual(['Client', 'Contractor', 'Other']);
  });

  it('shows an administrator the PLENG choice as well', async () => {
    server();
    const admin = setup({ isAdministrator: true });
    await admin.user.click(await screen.findByRole('button', { name: /add a new one/i }));
    const kinds = within(screen.getByLabelText(/^What kind of organisation/)).getAllByRole('option').map((option) => option.textContent);
    expect(kinds).toEqual(['Client', 'Contractor', 'Other', 'PLENG']);
  });

  it('needs a name before it can be created', async () => {
    server();
    const { user } = setup();
    await user.click(await screen.findByRole('button', { name: /add a new one/i }));
    expect(screen.getByRole('button', { name: /create and add/i })).toBeDisabled();
    await user.type(screen.getByLabelText(/^Organisation name/), 'M');
    expect(screen.getByRole('button', { name: /create and add/i })).toBeDisabled();
    await user.type(screen.getByLabelText(/^Organisation name/), 'ara');
    expect(screen.getByRole('button', { name: /create and add/i })).toBeEnabled();
  });

  it('keeps what was typed, and creates nothing, when the name is already taken', async () => {
    server({ 'POST /organisations': () => json({ success: false, error: { code: 'CONFLICT', message: 'An organisation with this name already exists', details: [] } }, 409) });
    const { onClose, user } = setup();
    await user.click(await screen.findByRole('button', { name: /add a new one/i }));
    await user.type(screen.getByLabelText(/^Organisation name/), 'Savannah Developments');
    await user.click(screen.getByRole('button', { name: /create and add/i }));
    expect(await screen.findByText(/already exists/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/^Organisation name/)).toHaveValue('Savannah Developments');
    expect(onClose).not.toHaveBeenCalled();
    expect(calls()).not.toContain('POST /projects/p1/organisations');
  });

  it('does not create the organisation a second time when putting it on the project failed and is retried', async () => {
    let attempts = 0;
    server({
      'POST /organisations': () => json({ success: true, data: { id: 'o-new', name: 'Mara Holdings', type: 'client' } }, 201),
      'POST /projects/p1/organisations': () => (++attempts === 1 ? json({ success: false, error: { code: 'INTERNAL', message: 'Something went wrong', details: [] } }, 500) : json({ success: true, data: {} }, 201)),
    });
    const { onClose, user } = setup();
    await user.click(await screen.findByRole('button', { name: /add a new one/i }));
    await user.type(screen.getByLabelText(/^Organisation name/), 'Mara Holdings');
    await user.click(screen.getByRole('button', { name: /create and add/i }));
    expect(await screen.findByText(/something went wrong/i)).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(/only adding it to the project is left/i);
    await user.click(screen.getByRole('button', { name: /create and add/i }));
    await vi.waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(calls().filter((call) => call === 'POST /organisations')).toHaveLength(1);
    expect(calls().filter((call) => call === 'POST /projects/p1/organisations')).toHaveLength(2);
  });
});
