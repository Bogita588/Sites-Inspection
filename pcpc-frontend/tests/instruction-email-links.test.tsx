import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { InstructionEmailLinks } from '@/components/inspection/InstructionEmailLinks';
import type { ApiLinkContact } from '@/types/api';

import { expectNoAxeViolations } from './axe';

const mocks = vi.hoisted(() => ({ contacts: { isPending: false, data: { contacts: [] as unknown[] } }, revoke: vi.fn(), renew: vi.fn(), toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('@/lib/toast', () => ({ useToast: () => mocks.toast }));
vi.mock('@/lib/email-links', () => ({
  useLinkContacts: () => mocks.contacts,
  useRevokeLinks: () => ({ isPending: false, mutateAsync: mocks.revoke }),
  useRenewLink: () => ({ isPending: false, mutateAsync: mocks.renew }),
}));

const contact = (over: Partial<ApiLinkContact> = {}): ApiLinkContact => ({ userId: 'u1', fullName: 'Collins Ogola', email: 'collins@build.test', roleKey: 'contractor_representative', hasAccount: false, linksSent: 2, workingLinks: 1, lastSentAt: '2026-11-20T08:00:00Z', lastOpenedAt: null, openCount: 0, ...over });
const set = (...rows: ApiLinkContact[]) => { mocks.contacts = { isPending: false, data: { contacts: rows } }; };

beforeEach(() => {
  mocks.revoke.mockReset().mockResolvedValue({ withdrawn: 1 });
  mocks.renew.mockReset().mockResolvedValue({ withdrawn: 1 });
  mocks.toast.success.mockReset();
  mocks.toast.error.mockReset();
});

describe('the email links panel', () => {
  it('shows nothing when no one was sent a link', () => {
    set();
    const { container } = render(<InstructionEmailLinks projectId="p" instructionId="i" />);
    expect(container).toBeEmptyDOMElement();
  });

  it('says who was sent a link and whether they opened it, in words', async () => {
    set(contact(), contact({ userId: 'u2', fullName: 'Amina Yusuf', workingLinks: 0, lastOpenedAt: '2026-11-21T09:30:00Z', openCount: 3, hasAccount: true }));
    const { container } = render(<InstructionEmailLinks projectId="p" instructionId="i" />);
    expect(screen.getByText(/Not opened yet/)).toBeInTheDocument();
    expect(screen.getByText(/3 times/)).toBeInTheDocument();
    expect(screen.getByText(/1 working link\./)).toBeInTheDocument();
    expect(screen.getByText(/No working link\./)).toBeInTheDocument();
    expect(screen.getByText(/Has an account\./)).toBeInTheDocument();
    // A person with no working link has nothing to withdraw.
    expect(screen.getAllByRole('button', { name: /Withdraw/ })).toHaveLength(1);
    await expectNoAxeViolations(container);
  });

  it('sends a fresh link and says so', async () => {
    set(contact());
    render(<InstructionEmailLinks projectId="p" instructionId="i" />);
    await userEvent.click(screen.getByRole('button', { name: 'Send Collins Ogola a fresh link' }));
    expect(mocks.renew).toHaveBeenCalledWith('u1');
    await waitFor(() => expect(mocks.toast.success).toHaveBeenCalledWith('A fresh link is on its way by email.'));
  });

  it('withdraws a person\'s links and says so', async () => {
    set(contact());
    render(<InstructionEmailLinks projectId="p" instructionId="i" />);
    await userEvent.click(screen.getByRole('button', { name: "Withdraw Collins Ogola's links" }));
    expect(mocks.revoke).toHaveBeenCalledWith('u1');
    await waitFor(() => expect(mocks.toast.success).toHaveBeenCalledWith('Links withdrawn.'));
  });

  it('tells the person when it did not work', async () => {
    set(contact());
    mocks.renew.mockRejectedValue(new Error('Contact not found'));
    render(<InstructionEmailLinks projectId="p" instructionId="i" />);
    await userEvent.click(screen.getByRole('button', { name: 'Send Collins Ogola a fresh link' }));
    await waitFor(() => expect(mocks.toast.error).toHaveBeenCalled());
  });
});
