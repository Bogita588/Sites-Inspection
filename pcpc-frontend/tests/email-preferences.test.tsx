import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { EmailPreferences } from '@/components/account/EmailPreferences';

const mutateAsync = vi.fn();
const refetch = vi.fn();
const toast = { success: vi.fn(), error: vi.fn() };
let state: { isPending: boolean; isError: boolean; data?: { categories: { category: string; label: string; emailEnabled: boolean }[] } };

vi.mock('@/lib/toast', () => ({ useToast: () => toast }));
vi.mock('@/lib/queries', () => ({
  useNotificationPreferences: () => ({ ...state, refetch }),
  useSetNotificationPreference: () => ({ mutateAsync, isPending: false }),
}));
vi.setConfig({ testTimeout: 30_000 });

beforeEach(() => {
  vi.clearAllMocks();
  mutateAsync.mockResolvedValue({});
  state = { isPending: false, isError: false, data: { categories: [{ category: 'instruction', label: 'Instruction updates', emailEnabled: true }] } };
});

describe('email settings on My account', () => {
  it('shows each kind of message with its switch, and the address it goes to', () => {
    render(<EmailPreferences email="jane@example.com" />);
    expect(screen.getByText('jane@example.com')).toBeInTheDocument();
    expect(screen.getByRole('switch', { name: /instruction updates/i })).toHaveAttribute('aria-checked', 'true');
  });

  it('switches a kind off, and says so', async () => {
    render(<EmailPreferences email="jane@example.com" />);
    await userEvent.click(screen.getByRole('switch', { name: /instruction updates/i }));
    await waitFor(() => expect(mutateAsync).toHaveBeenCalledWith({ category: 'instruction', emailEnabled: false }));
    expect(toast.success).toHaveBeenCalledWith('Email switched off.');
  });

  it('switches it back on from off', async () => {
    state.data!.categories[0]!.emailEnabled = false;
    render(<EmailPreferences email="jane@example.com" />);
    expect(screen.getByRole('switch')).toHaveAttribute('aria-checked', 'false');
    await userEvent.click(screen.getByRole('switch'));
    await waitFor(() => expect(mutateAsync).toHaveBeenCalledWith({ category: 'instruction', emailEnabled: true }));
  });

  it('reports a failed save without crashing', async () => {
    mutateAsync.mockRejectedValue(new Error('nope'));
    render(<EmailPreferences email="jane@example.com" />);
    await userEvent.click(screen.getByRole('switch'));
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
  });

  it('offers a retry when the settings cannot be loaded', async () => {
    state = { isPending: false, isError: true };
    render(<EmailPreferences email="jane@example.com" />);
    await userEvent.click(screen.getByRole('button', { name: /try again/i }));
    expect(refetch).toHaveBeenCalled();
  });
});
