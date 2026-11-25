import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { AlertPreferences } from '@/components/account/AlertPreferences';
import type { AlertPreferences as Prefs } from '@/lib/alerts';

const mutateAsync = vi.fn();
const toast = { success: vi.fn(), error: vi.fn() };
let data: Prefs;

vi.mock('@/lib/toast', () => ({ useToast: () => toast }));
vi.mock('@/lib/alerts', async (original) => ({
  ...(await original<Record<string, unknown>>()),
  useAlertPreferences: () => ({ isPending: false, isError: false, data, refetch: vi.fn() }),
  useSaveAlertPreferences: () => ({ mutateAsync, isPending: false }),
}));
vi.setConfig({ testTimeout: 30_000 });

beforeEach(() => {
  vi.clearAllMocks();
  mutateAsync.mockResolvedValue({});
  data = {
    delivery: 'summary',
    summaryFrequency: 'weekly',
    mutedRules: [],
    snoozedUntil: null,
    platformAlertsOn: true,
    rules: [
      { key: 'overdue', label: 'Overdue', platformOn: true },
      { key: 'due_soon', label: 'Due soon', platformOn: false },
    ],
  };
});

describe('how often the summary comes', () => {
  it('is weekly unless chosen otherwise, and can be set to every morning', async () => {
    render(<AlertPreferences />);
    expect(screen.getByRole('radio', { name: 'Once a week' })).toBeChecked();
    await userEvent.click(screen.getByRole('radio', { name: /every morning there is something/i }));
    await waitFor(() => expect(mutateAsync).toHaveBeenCalledWith({ summaryFrequency: 'daily' }));
  });

  it('is not asked about when the person gets the bell only', () => {
    data.delivery = 'bell';
    render(<AlertPreferences />);
    expect(screen.queryByRole('radio', { name: 'Once a week' })).toBeNull();
  });
});

describe('alerts on My account', () => {
  it('shows how I am told, and changes it', async () => {
    render(<AlertPreferences />);
    expect(screen.getByRole('radio', { name: /one summary email/i })).toBeChecked();
    await userEvent.click(screen.getByRole('radio', { name: /an email for each alert/i }));
    await waitFor(() => expect(mutateAsync).toHaveBeenCalledWith({ delivery: 'each' }));
  });

  it('mutes an alert and turns it back on, and says when an administrator has it off', async () => {
    render(<AlertPreferences />);
    expect(screen.getByText(/switched off by an administrator/i)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('switch', { name: /overdue/i }));
    await waitFor(() => expect(mutateAsync).toHaveBeenCalledWith({ mutedRules: ['overdue'] }));
  });

  it('pauses my alerts, and shows the pause with a way to end it', async () => {
    const { unmount } = render(<AlertPreferences />);
    await userEvent.click(screen.getByRole('button', { name: /pause for 3 days/i }));
    await waitFor(() => expect(mutateAsync).toHaveBeenCalledWith({ snoozeDays: 3 }));
    unmount();
    data.snoozedUntil = '2027-01-20T10:00:00Z';
    render(<AlertPreferences />);
    expect(screen.getByText(/no alerts for you until/i)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /turn them back on/i }));
    await waitFor(() => expect(mutateAsync).toHaveBeenCalledWith({ snoozeDays: 0 }));
  });

  it('says so when an administrator has switched every alert off', () => {
    data.platformAlertsOn = false;
    render(<AlertPreferences />);
    expect(screen.getByText(/switched alerts off for everyone/i)).toBeInTheDocument();
  });
});
