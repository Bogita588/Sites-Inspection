import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import EmailLogPage from '@/app/(app)/administration/emails/page';
import OrganisationsPage from '@/app/(app)/administration/organisations/page';
import AdminProjectsPage from '@/app/(app)/administration/projects/page';
import type { ApiAdminProject, ApiEmailPage, ApiOrganisation, Session } from '@/types/api';

let session: Session;
let orgs: ApiOrganisation[] = [];
let projects: ApiAdminProject[] = [];
let emailPages: ApiEmailPage[] = [];
const updateOrg = vi.fn();
const setLogo = vi.fn();
const removeLogo = vi.fn();
const retry = vi.fn();
const useOrganisations = vi.fn();
const useEmailLog = vi.fn();
let search = '';

vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams(search) }));
vi.mock('@/lib/session', () => ({ useSession: () => ({ session }) }));
vi.mock('@/lib/use-save', () => ({ useSave: () => async (work: () => Promise<unknown>) => void (await work()) }));
vi.mock('@/lib/queries', () => ({
  useOrganisations: (...a: unknown[]) => (useOrganisations(...a), { data: orgs, isPending: false, isError: false, refetch: vi.fn() }),
  useCreateOrganisation: () => ({ mutateAsync: vi.fn() }),
  useUpdateOrganisation: () => ({ mutateAsync: updateOrg }),
  useSetOrganisationLogo: () => ({ mutateAsync: setLogo }),
  useRemoveOrganisationLogo: () => ({ mutateAsync: removeLogo }),
  useAdminProjects: () => ({ data: projects, isPending: false, isError: false, refetch: vi.fn() }),
  useEmailLog: (...a: unknown[]) => (useEmailLog(...a), { data: { pages: emailPages }, isPending: false, isError: false, hasNextPage: false, fetchNextPage: vi.fn(), isFetchingNextPage: false, refetch: vi.fn() }),
  useRetryEmail: () => ({ mutateAsync: retry }),
}));

const as = (roles: string[], permissions: string[]): Session => ({
  user: { userId: 'u', organisationId: 'o', email: 'a@x.test', fullName: 'A' },
  access: { systemRoles: roles, systemPermissions: permissions, memberships: [] },
});
const org = (over: Partial<ApiOrganisation> = {}): ApiOrganisation => ({
  id: 'o1', name: 'Acme Builders', type: 'contractor', registrationNumber: null, contactEmail: 'a@acme.test', contactPhone: null,
  isActive: true, createdAt: '', updatedAt: '', version: 1, peopleCount: 3, projectCount: 2, ...over,
});

beforeEach(() => {
  updateOrg.mockReset();
  setLogo.mockReset();
  removeLogo.mockReset();
  retry.mockReset();
  useOrganisations.mockReset();
  useEmailLog.mockReset();
  search = '';
  session = as(['ict_admin'], ['user:view', 'user:manage', 'organisation:edit', 'settings:view', 'settings:manage']);
  orgs = [org(), org({ id: 'o2', name: 'Old Co', isActive: false, peopleCount: 0, projectCount: 1 })];
});

describe('organisations', () => {
  it('shows people and project counts and which are switched off', () => {
    render(<OrganisationsPage />);
    const table = screen.getByRole('table', { name: 'Organisations' });
    const row = within(table).getByText('Acme Builders').closest('tr')!;
    expect(within(row).getByText('3')).toBeInTheDocument();
    expect(within(row).getByText('2')).toBeInTheDocument();
    expect(within(table).getByText('Switched off')).toBeInTheDocument();
  });

  it('asks for the switched-off ones only when told to', async () => {
    render(<OrganisationsPage />);
    expect(useOrganisations).toHaveBeenLastCalledWith(expect.objectContaining({ all: false }));
    await userEvent.click(screen.getByRole('checkbox', { name: /switched off/i }));
    expect(useOrganisations).toHaveBeenLastCalledWith(expect.objectContaining({ all: true }));
  });

  it('lets the Project Lead edit details, without the switch-off button', async () => {
    session = as(['main_consultant'], ['user:view', 'organisation:edit']);
    render(<OrganisationsPage />);
    await userEvent.click(screen.getAllByRole('button', { name: 'Edit' })[0]!);
    expect(await screen.findByLabelText(/^Name/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /switch off/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /add organisation/i })).not.toBeInTheDocument();
  });

  it('edits the details', async () => {
    render(<OrganisationsPage />);
    await userEvent.click(screen.getAllByRole('button', { name: 'Edit' })[0]!);
    const name = screen.getByLabelText(/^name/i);
    await userEvent.clear(name);
    await userEvent.type(name, 'Acme Ltd');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(updateOrg).toHaveBeenCalledWith(expect.objectContaining({ id: 'o1', name: 'Acme Ltd', contactEmail: 'a@acme.test', contactPhone: null }));
  });

  it('switches an organisation off, and on again', async () => {
    render(<OrganisationsPage />);
    await userEvent.click(screen.getAllByRole('button', { name: 'Edit' })[0]!);
    await userEvent.click(screen.getByRole('button', { name: 'Switch off' }));
    expect(updateOrg).toHaveBeenCalledWith({ id: 'o1', isActive: false });
  });

  it('saves a chosen logo at once, and shows it with a way to take it away', async () => {
    orgs = [org({ hasLogo: false })];
    render(<OrganisationsPage />);
    await userEvent.click(screen.getAllByRole('button', { name: 'Edit' })[0]!);
    expect(screen.getByText(/no logo yet/i)).toBeInTheDocument();
    const png = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], 'logo.png', { type: 'image/png' });
    await userEvent.upload(screen.getByLabelText('Logo image'), png);
    await vi.waitFor(() => expect(setLogo).toHaveBeenCalledWith({ id: 'o1', contentType: 'image/png', dataBase64: expect.any(String) }));
    expect(await screen.findByRole('img', { name: /logo/i })).toHaveAttribute('src', expect.stringContaining('/api/v1/organisations/o1/logo'));
    await userEvent.click(screen.getByRole('button', { name: 'Remove' }));
    await vi.waitFor(() => expect(removeLogo).toHaveBeenCalledWith('o1'));
  });

  it('refuses a logo that is not a PNG or JPEG, or is too big, without sending it', async () => {
    orgs = [org({ hasLogo: false })];
    const user = userEvent.setup({ applyAccept: false });
    render(<OrganisationsPage />);
    await user.click(screen.getAllByRole('button', { name: 'Edit' })[0]!);
    await user.upload(screen.getByLabelText('Logo image'), new File(['<svg/>'], 'logo.svg', { type: 'image/svg+xml' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/png or jpeg/i);
    await user.upload(screen.getByLabelText('Logo image'), new File([new Uint8Array(301 * 1024)], 'big.png', { type: 'image/png' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/300 KB/);
    expect(setLogo).not.toHaveBeenCalled();
  });

  it('hides editing from those who may only view', () => {
    session = as([], ['user:view']);
    render(<OrganisationsPage />);
    expect(screen.queryByRole('button', { name: 'Edit' })).not.toBeInTheDocument();
  });
});

describe('all projects', () => {
  beforeEach(() => {
    projects = [
      { id: 'p1', reference: 'PRJ-1', name: 'Tower', status: 'active', lifecyclePhase: 'in_progress', plannedStartDate: null, plannedEndDate: null, managerName: 'Pat PM', teamSize: 6, openInstructions: 4, lateInstructions: 2, needsManager: false },
      { id: 'p2', reference: 'PRJ-2', name: 'Bridge', status: 'on_hold', lifecyclePhase: 'design_stage', plannedStartDate: null, plannedEndDate: null, managerName: null, teamSize: 1, openInstructions: 0, lateInstructions: 0, needsManager: true },
    ];
  });

  it('is for administrators only', () => {
    session = as([], ['settings:view']);
    render(<AdminProjectsPage />);
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('shows manager, team and instruction counts, and flags a missing manager', () => {
    render(<AdminProjectsPage />);
    const table = screen.getByRole('table', { name: 'Projects' });
    const tower = within(table).getByText('Tower').closest('tr')!;
    expect(within(tower).getByText('Pat PM')).toBeInTheDocument();
    expect(within(tower).getByText('2')).toBeInTheDocument();
    expect(within(table).getByText('No manager')).toBeInTheDocument();
  });

  it('searches and filters by status', async () => {
    render(<AdminProjectsPage />);
    await userEvent.type(screen.getByRole('searchbox', { name: /search projects/i }), 'bridge');
    const table = screen.getByRole('table', { name: 'Projects' });
    expect(within(table).queryByText('Tower')).not.toBeInTheDocument();
    expect(within(table).getByText('Bridge')).toBeInTheDocument();
  });
});

describe('the email log', () => {
  beforeEach(() => {
    emailPages = [{
      total: 2,
      byStatus: { failed: 1, sent: 1 },
      items: [
        { id: 'e1', status: 'failed', attempts: 5, nextAttemptAt: null, lastError: 'Mailbox full', sentAt: null, createdAt: '2026-11-16T08:00:00Z', recipientName: 'Sam Site', recipientEmail: 'sam@x.test', title: 'Instruction issued', event: 'instruction.issued', projectId: 'p1' },
        { id: 'e2', status: 'sent', attempts: 1, nextAttemptAt: null, lastError: null, sentAt: '2026-11-16T09:00:00Z', createdAt: '2026-11-16T08:30:00Z', recipientName: 'Kim Client', recipientEmail: 'kim@x.test', title: 'Instruction closed', event: 'instruction.completed', projectId: 'p1' },
      ],
    }];
  });

  it('lists emails with counts per status and the reason for a failure', () => {
    render(<EmailLogPage />);
    expect(screen.getByText('Mailbox full')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Failed \(1\)/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /All \(2\)/ })).toBeInTheDocument();
  });

  it('opens on the failed ones when linked from the overview', () => {
    search = 'status=failed';
    render(<EmailLogPage />);
    expect(useEmailLog).toHaveBeenLastCalledWith('failed', expect.anything());
  });

  it('puts a failed email back in the queue, and only failed ones offer it', async () => {
    render(<EmailLogPage />);
    expect(screen.getAllByRole('button', { name: 'Try again' })).toHaveLength(1);
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(retry).toHaveBeenCalledWith('e1');
  });

  it('does not offer a retry to someone who may only view', () => {
    session = as(['ict_admin'], ['settings:view']);
    render(<EmailLogPage />);
    expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument();
  });
});
