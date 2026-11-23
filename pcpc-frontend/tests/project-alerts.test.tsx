import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ProjectAlerts } from '@/components/projects/ProjectAlerts';

const mutateAsync = vi.fn();
const toast = { success: vi.fn(), error: vi.fn() };

vi.mock('@/lib/toast', () => ({ useToast: () => toast }));
vi.mock('@/lib/queries', () => ({ useSetProjectAlerts: () => ({ mutateAsync, isPending: false }) }));
vi.setConfig({ testTimeout: 30_000 });

beforeEach(() => {
  vi.clearAllMocks();
  mutateAsync.mockResolvedValue({});
});

describe('alerts on one project', () => {
  it('switches the project off', async () => {
    render(<ProjectAlerts project={{ id: 'p1', alertsEnabled: true, alertsPausedUntil: null }} />);
    await userEvent.click(screen.getByRole('switch', { name: /alerts on this project/i }));
    await waitFor(() => expect(mutateAsync).toHaveBeenCalledWith({ enabled: false }));
  });

  it('pauses until a day, and shows a pause that is running with a way to end it', async () => {
    const { unmount } = render(<ProjectAlerts project={{ id: 'p1', alertsEnabled: true, alertsPausedUntil: null }} />);
    expect(screen.getByRole('button', { name: /^pause$/i })).toBeDisabled();
    await userEvent.type(screen.getByLabelText(/pause until/i), '2999-01-10');
    await userEvent.click(screen.getByRole('button', { name: /^pause$/i }));
    await waitFor(() => expect(mutateAsync).toHaveBeenCalledWith({ pausedUntil: '2999-01-10' }));
    unmount();
    render(<ProjectAlerts project={{ id: 'p1', alertsEnabled: true, alertsPausedUntil: '2999-01-10' }} />);
    expect(screen.getByText(/paused until/i)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /end the pause/i }));
    await waitFor(() => expect(mutateAsync).toHaveBeenCalledWith({ pausedUntil: null }));
  });

  it('does not offer a pause while the project is off', () => {
    render(<ProjectAlerts project={{ id: 'p1', alertsEnabled: false }} />);
    expect(screen.getByText('Alerts are off')).toBeInTheDocument();
    expect(screen.queryByLabelText(/pause until/i)).not.toBeInTheDocument();
  });
});
