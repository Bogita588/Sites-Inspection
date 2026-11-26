import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { TeamPicker } from '@/components/admin/TeamPicker';
import { defaultProjectRole, matchesSearch } from '@/lib/team';
import { ToastProvider } from '@/lib/toast';

vi.setConfig({ testTimeout: 30_000 });

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const fetchMock = vi.fn();

const people = [
  { id: 'u-pm', fullName: 'Pat Manager', email: 'pat@pleng.test', organisationId: 'o-pleng', organisationName: 'PLENG', status: 'active', usualRoleKey: 'project_manager' },
  { id: 'u-arch', fullName: 'Ann Architect', email: 'ann@pleng.test', organisationId: 'o-pleng', organisationName: 'PLENG', status: 'active', usualRoleKey: null },
  { id: 'u-con', fullName: 'Bob Builder', email: 'bob@build.test', organisationId: 'o-build', organisationName: 'BuildCo', status: 'invited', usualRoleKey: null },
  { id: 'u-off', fullName: 'Gone Away', email: 'gone@build.test', organisationId: 'o-build', organisationName: 'BuildCo', status: 'disabled', usualRoleKey: null },
  { id: 'u-sur', fullName: 'Sam Surveyor', email: 'sam@survey.test', organisationId: 'o-survey', organisationName: 'Surveyors Ltd', status: 'active', usualRoleKey: null },
];
const organisations = [
  { id: 'o-pleng', name: 'PLENG', type: 'pleng' },
  { id: 'o-build', name: 'BuildCo', type: 'contractor' },
  { id: 'o-survey', name: 'Surveyors Ltd', type: 'other' },
];

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
  fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
    const path = String(url);
    if (path.includes('/team') && init?.method === 'POST') return json({ success: true, data: { added: [], skipped: [], organisationsAdded: [] } }, 201);
    if (path.includes('/organisations')) return json({ success: true, data: organisations, meta: {} });
    if (path.includes('/users')) return json({ success: true, data: people, meta: {} });
    return json({ success: true, data: [] });
  });
});

const show = (props: Partial<React.ComponentProps<typeof TeamPicker>> = {}) => {
  const onDone = vi.fn();
  const onSecondary = vi.fn();
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <ToastProvider>
        <TeamPicker projectId="p1" alreadyOnProject={new Set(['u-pm'])} onSecondary={onSecondary} onDone={onDone} {...props} />
      </ToastProvider>
    </QueryClientProvider>,
  );
  return { onDone, onSecondary };
};
const postedBody = () => JSON.parse(String(fetchMock.mock.calls.find(([, init]) => init?.method === 'POST')?.[1]?.body));

describe('choosing a project team by ticking people', () => {
  it('lists people by organisation, leaves out disabled people, and shows who is already on the project', async () => {
    show();
    expect(await screen.findByRole('region', { name: 'PLENG' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'BuildCo' })).toBeInTheDocument();
    expect(screen.queryByText('Gone Away')).toBeNull();
    const pat = screen.getByRole('checkbox', { name: 'Pat Manager' });
    expect(pat).toBeChecked();
    expect(pat).toBeDisabled();
    expect(screen.getByText('On this project')).toBeInTheDocument();
  });

  it('finds people by name, email or organisation', async () => {
    const user = userEvent.setup({ delay: null });
    show();
    await screen.findByRole('region', { name: 'PLENG' });
    await user.type(screen.getByLabelText(/search people/i), 'build');
    expect(screen.getByRole('checkbox', { name: 'Bob Builder' })).toBeInTheDocument();
    expect(screen.queryByRole('checkbox', { name: 'Ann Architect' })).toBeNull();
    fireEvent.change(screen.getByLabelText(/search people/i), { target: { value: 'zzz' } });
    expect(screen.getByText(/no one matches/i)).toBeInTheDocument();
  });

  it('ticks someone with the role that suits their organisation, lets it change, and sends everyone in one request', async () => {
    const user = userEvent.setup({ delay: null });
    const { onDone } = show();
    await screen.findByRole('region', { name: 'PLENG' });
    await user.click(screen.getByRole('checkbox', { name: 'Ann Architect' }));
    await user.click(screen.getByRole('checkbox', { name: 'Bob Builder' }));
    expect(screen.getByLabelText('Role of Ann Architect')).toHaveValue('consultant');
    expect(screen.getByLabelText('Role of Bob Builder')).toHaveValue('contractor_representative');
    await user.selectOptions(screen.getByLabelText('Role of Ann Architect'), 'clerk_of_works');
    expect(screen.getByText('2 ticked')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /add to project \(2\)/i }));
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(postedBody()).toEqual({ people: [{ userId: 'u-arch', roleKey: 'clerk_of_works' }, { userId: 'u-con', roleKey: 'contractor_representative' }] });
  });

  it("ticks a person with their own usual role first", async () => {
    expect(defaultProjectRole({ usualRoleKey: 'project_manager' }, 'contractor')).toBe('project_manager');
    expect(defaultProjectRole({ usualRoleKey: null }, 'client')).toBe('client_representative');
    expect(defaultProjectRole({ usualRoleKey: null }, 'pleng')).toBe('consultant');
  });

  it('asks for the role of an organisation of another kind, and sends it', async () => {
    const user = userEvent.setup({ delay: null });
    show();
    const group = await screen.findByRole('region', { name: 'Surveyors Ltd' });
    expect(within(group).queryByLabelText(/their role on this project/i)).toBeNull();
    await user.click(screen.getByRole('checkbox', { name: 'Sam Surveyor' }));
    await user.selectOptions(within(group).getByLabelText(/their role on this project/i), 'contractor');
    await user.click(screen.getByRole('button', { name: /add to project \(1\)/i }));
    await waitFor(() => expect(postedBody().organisationRoles).toEqual({ 'o-survey': 'contractor' }));
  });

  it('does not ask the role of an organisation whose person is ticked as a beneficiary representative: it is always a beneficiary', async () => {
    const user = userEvent.setup({ delay: null });
    const { onDone } = show();
    const group = await screen.findByRole('region', { name: 'Surveyors Ltd' });
    await user.click(screen.getByRole('checkbox', { name: 'Sam Surveyor' }));
    expect(within(group).getByLabelText(/their role on this project/i)).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText('Role of Sam Surveyor'), 'beneficiary_representative');
    expect(within(group).queryByLabelText(/their role on this project/i)).toBeNull();
    await user.click(screen.getByRole('button', { name: /add to project \(1\)/i }));
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(postedBody()).toEqual({ people: [{ userId: 'u-sur', roleKey: 'beneficiary_representative' }] });
  });

  it('keeps the ticks and sends nothing more when the server refuses', async () => {
    fetchMock.mockImplementation(async (url: string, init?: RequestInit) =>
      String(url).includes('/team') && init?.method === 'POST'
        ? json({ success: false, error: { code: 'VALIDATION_ERROR', message: 'Add the client organisation first', details: [] } }, 400)
        : String(url).includes('/organisations') ? json({ success: true, data: organisations, meta: {} }) : json({ success: true, data: people, meta: {} }),
    );
    const user = userEvent.setup({ delay: null });
    const { onDone } = show();
    await screen.findByRole('region', { name: 'PLENG' });
    await user.click(screen.getByRole('checkbox', { name: 'Ann Architect' }));
    await user.click(screen.getByRole('button', { name: /add to project/i }));
    expect(await screen.findByText('Add the client organisation first')).toBeInTheDocument();
    expect(onDone).not.toHaveBeenCalled();
    expect(screen.getByRole('checkbox', { name: 'Ann Architect' })).toBeChecked();
  });

  it('keeps the add button off until someone is ticked, and skips on request', async () => {
    const user = userEvent.setup({ delay: null });
    const { onSecondary } = show({ secondaryLabel: 'Skip for now' });
    await screen.findByRole('region', { name: 'PLENG' });
    expect(screen.getByRole('button', { name: /add to project/i })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: /skip for now/i }));
    expect(onSecondary).toHaveBeenCalled();
  });
});

describe('searching people', () => {
  it('matches every word typed against name, email and organisation', () => {
    const ann = { fullName: 'Ann Architect', email: 'ann@pleng.test', organisationName: 'PLENG' };
    expect(matchesSearch(ann, '')).toBe(true);
    expect(matchesSearch(ann, 'ann pleng')).toBe(true);
    expect(matchesSearch(ann, 'ann build')).toBe(false);
  });
});

describe('the way to someone not on the list', () => {
  it('has no Add person on site button unless it is offered', async () => {
    show();
    await screen.findByText('Ann Architect');
    expect(screen.queryByRole('button', { name: /add person on site/i })).toBeNull();
  });

  it('calls the on-site route when the button is pressed', async () => {
    const onAddOnSite = vi.fn();
    show({ onAddOnSite });
    await userEvent.click(await screen.findByRole('button', { name: /add person on site/i }));
    expect(onAddOnSite).toHaveBeenCalled();
  });
});

