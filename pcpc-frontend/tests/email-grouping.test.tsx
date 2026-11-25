import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { EmailGrouping } from '@/components/account/EmailGrouping';

const mutateAsync = vi.fn();
const toast = { success: vi.fn(), error: vi.fn() };
let mode: string;

vi.mock('@/lib/toast', () => ({ useToast: () => toast }));
vi.mock('@/lib/queries', () => ({
  useEmailPreferences: () => ({ isPending: false, isError: false, data: { threadMode: mode }, refetch: vi.fn() }),
  useSetThreadMode: () => ({ mutateAsync, isPending: false }),
}));
vi.setConfig({ testTimeout: 30_000 });

beforeEach(() => {
  vi.clearAllMocks();
  mutateAsync.mockResolvedValue({});
  mode = 'inspection';
});

describe('how my emails are grouped, on My account', () => {
  it('shows the current choice, one conversation per inspection by default', () => {
    render(<EmailGrouping />);
    expect(screen.getByRole('radio', { name: /one conversation per inspection/i })).toBeChecked();
  });

  it('changes it to one conversation per project, and to separate emails', async () => {
    render(<EmailGrouping />);
    await userEvent.click(screen.getByRole('radio', { name: /one conversation per project/i }));
    await waitFor(() => expect(mutateAsync).toHaveBeenCalledWith('project'));
    await userEvent.click(screen.getByRole('radio', { name: /separate emails/i }));
    await waitFor(() => expect(mutateAsync).toHaveBeenCalledWith('separate'));
  });
});
