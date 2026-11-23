import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { AlertSettings } from '@/components/admin/AlertSettings';
import type { AlertSettings as Settings } from '@/lib/alerts';

const update = vi.fn();
const reset = vi.fn();
const testEmail = vi.fn();
const toast = { success: vi.fn(), error: vi.fn() };
let allowed: string[];
let data: Settings;

vi.mock('@/lib/toast', () => ({ useToast: () => toast }));
vi.mock('@/lib/session', () => ({ useSession: () => ({ session: {} }) }));
vi.mock('@/lib/portal', () => ({ canDo: (_s: unknown, action: string) => allowed.includes(action) }));
vi.mock('@/lib/alerts', async (original) => ({
  ...(await original<Record<string, unknown>>()),
  useAlertSettings: () => ({ isPending: false, data }),
  useAlertSettingsActions: () => ({ update: { mutateAsync: update, isPending: false }, reset: { mutateAsync: reset, isPending: false }, testEmail: { mutateAsync: testEmail, isPending: false } }),
}));
vi.setConfig({ testTimeout: 30_000 });

beforeEach(() => {
  vi.clearAllMocks();
  allowed = ['settings:view', 'settings:manage'];
  update.mockResolvedValue({});
  reset.mockResolvedValue({});
  testEmail.mockResolvedValue({});
  data = {
    enabled: true,
    rules: {
      unacknowledged: { enabled: true, value: 24 },
      due_soon: { enabled: true, value: 2 },
      overdue: { enabled: true, value: 7 },
      verification_waiting: { enabled: true, value: 48 },
      question_unanswered: { enabled: true, value: 24 },
    },
    quietHours: { from: '19:00', to: '07:00' },
    quietDays: [],
    summary: { enabled: true, time: '07:00' },
    unconfirmedReminder: { enabled: true, hours: 24 },
  };
});

describe('alert settings in Administration', () => {
  it('shows every alert with its number, and saves only when asked', async () => {
    render(<AlertSettings />);
    const save = screen.getByRole('button', { name: /save changes/i });
    expect(save).toBeDisabled();
    await userEvent.click(screen.getByRole('switch', { name: /send the overdue alert/i }));
    await userEvent.click(screen.getByRole('checkbox', { name: 'Sunday' }));
    expect(save).toBeEnabled();
    await userEvent.click(save);
    await waitFor(() => expect(update).toHaveBeenCalled());
    const sent = update.mock.calls[0]![0] as Settings;
    expect(sent.rules.overdue.enabled).toBe(false);
    expect(sent.quietDays).toEqual([0]);
    expect(toast.success).toHaveBeenCalledWith('Alert settings saved.');
  });

  it('turns every alert off from the one switch, and resets to the defaults', async () => {
    render(<AlertSettings />);
    await userEvent.click(screen.getByRole('switch', { name: /^send alerts$/i }));
    expect(screen.getByText('Alerts are off')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /reset to defaults/i }));
    await waitFor(() => expect(reset).toHaveBeenCalled());
  });

  it('sends a test email to me', async () => {
    render(<AlertSettings />);
    await userEvent.click(screen.getByRole('button', { name: /send me a test email/i }));
    await waitFor(() => expect(testEmail).toHaveBeenCalled());
    expect(toast.success).toHaveBeenCalledWith('A test email is on its way to you.');
  });

  it('only shows the settings to someone who may not change them', () => {
    allowed = ['settings:view'];
    render(<AlertSettings />);
    expect(screen.queryByRole('button', { name: /save changes/i })).not.toBeInTheDocument();
  });

  it('shows nothing without permission to see settings', () => {
    allowed = [];
    const { container } = render(<AlertSettings />);
    expect(container).toBeEmptyDOMElement();
  });
});
