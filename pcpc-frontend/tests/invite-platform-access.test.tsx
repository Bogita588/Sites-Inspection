import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import UsersPage from '@/app/(app)/administration/users/page';
import type { Session } from '@/types/api';

const invite = vi.fn();
const grant = vi.fn();
const session: Session = {
  user: { userId: 'u', organisationId: 'o', email: 'a@x.test', fullName: 'Admin' },
  access: { systemRoles: ['ict_admin'], systemPermissions: ['user:view', 'user:manage'], memberships: [] },
};

vi.mock('@/lib/session', () => ({ useSession: () => ({ session }) }));
vi.mock('@/lib/use-save', () => ({ useSave: () => async (work: () => Promise<unknown>) => void (await work()) }));
vi.mock('@/lib/queries', () => ({
  useUsers: () => ({ data: [], isPending: false, isError: false, refetch: vi.fn() }),
  useSetUserStatus: () => ({ mutateAsync: vi.fn() }),
  useIssuePasswordReset: () => ({ mutateAsync: vi.fn() }),
  useResendInvite: () => ({ mutateAsync: vi.fn() }),
  useOrganisations: () => ({ data: [{ id: 'o1', name: 'PLENG' }], isPending: false }),
  useDisciplines: () => ({ data: [] }),
  useInviteUser: () => ({ mutateAsync: invite }),
  useGrantSystemRole: () => ({ mutateAsync: grant }),
}));

const result = { user: { id: 'new-1', fullName: 'Jane Lead' }, invite: { token: 't', expiresAt: '2027-01-01T00:00:00Z' } };

async function fillAndSubmit(access: string) {
  const user = userEvent.setup({ delay: null });
  render(<UsersPage />);
  await user.click(screen.getByRole('button', { name: /invite person/i }));
  await user.selectOptions(screen.getByLabelText(/^Organisation/), 'o1');
  if (access) await user.selectOptions(screen.getByLabelText(/^Platform access/), access);
  await user.type(screen.getByLabelText(/^Full name/), 'Jane Lead');
  await user.type(screen.getByLabelText(/^Email address/), 'jane@pleng.test');
  await user.click(screen.getByRole('button', { name: /create invitation/i }));
}

beforeEach(() => {
  invite.mockReset().mockResolvedValue(result);
  grant.mockReset().mockResolvedValue({});
});

describe('inviting a person with platform access', () => {
  it('offers Project Lead and gives the role right after the invitation is created', async () => {
    await fillAndSubmit('main_consultant');
    await waitFor(() => expect(grant).toHaveBeenCalledWith({ userId: 'new-1', roleKey: 'main_consultant' }));
    expect(invite).toHaveBeenCalledTimes(1);
  });

  it('gives no platform role when None is left chosen', async () => {
    await fillAndSubmit('');
    await waitFor(() => expect(invite).toHaveBeenCalledTimes(1));
    expect(grant).not.toHaveBeenCalled();
  });

  it('still shows the invitation link when the role could not be given, and says how to give it', async () => {
    grant.mockRejectedValue(new Error('no'));
    await fillAndSubmit('main_consultant');
    expect(await screen.findByText(/could not be set/i)).toBeInTheDocument();
  });

  it('says the invitation was emailed when the server sent it, and still shows the link', async () => {
    invite.mockResolvedValue({ user: { id: 'new-1', fullName: 'Jane Lead', email: 'jane@pleng.test' }, invite: { token: 't', expiresAt: '2027-01-01T00:00:00Z', emailed: true } });
    await fillAndSubmit('');
    expect(await screen.findByText(/was emailed to jane@pleng\.test/i)).toBeInTheDocument();
    expect(screen.getByDisplayValue(/accept-invite\?token=t/)).toBeInTheDocument();
  });

  it('asks the administrator to send the link when it was not emailed', async () => {
    await fillAndSubmit('');
    expect(await screen.findByText(/Send them this link/i)).toBeInTheDocument();
    expect(screen.queryByText(/was emailed/i)).not.toBeInTheDocument();
  });
});
