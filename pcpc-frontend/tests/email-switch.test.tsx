import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { EmailSwitch } from '@/components/admin/EmailSwitch';

const mutateAsync = vi.fn();
const toast = { success: vi.fn(), error: vi.fn() };
let allowed: string[];
let enabled: boolean;

vi.mock('@/lib/toast', () => ({ useToast: () => toast }));
vi.mock('@/lib/session', () => ({ useSession: () => ({ session: {} }) }));
vi.mock('@/lib/portal', () => ({ canDo: (_s: unknown, action: string) => allowed.includes(action) }));
vi.mock('@/lib/queries', () => ({
  useSettings: () => ({ isPending: false, isError: false, data: { email: { enabled, updatedAt: null, updatedBy: null } }, refetch: vi.fn() }),
  useSetEmailEnabled: () => ({ mutateAsync, isPending: false }),
}));
vi.setConfig({ testTimeout: 30_000 });

beforeEach(() => {
  vi.clearAllMocks();
  mutateAsync.mockResolvedValue({});
  allowed = ['settings:view', 'settings:manage'];
  enabled = false;
});

describe('the email switch in Administration', () => {
  it('says email is off, and turns it on', async () => {
    render(<EmailSwitch />);
    expect(screen.getByText('Email is off')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('switch', { name: /send email/i }));
    await waitFor(() => expect(mutateAsync).toHaveBeenCalledWith(true));
    expect(toast.success).toHaveBeenCalledWith('Email switched on.');
  });

  it('turns it off from on', async () => {
    enabled = true;
    render(<EmailSwitch />);
    expect(screen.getByText('Email is on')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('switch'));
    await waitFor(() => expect(mutateAsync).toHaveBeenCalledWith(false));
  });

  it('can be seen but not changed without permission to manage', () => {
    allowed = ['settings:view'];
    render(<EmailSwitch />);
    expect(screen.getByRole('switch')).toBeDisabled();
  });

  it('is not shown to people who may not view settings', () => {
    allowed = [];
    const { container } = render(<EmailSwitch />);
    expect(container).toBeEmptyDOMElement();
  });
});
