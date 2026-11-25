import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ProjectEmailSwitches } from '@/components/projects/ProjectEmailSwitches';
import { notificationHref } from '@/components/shell/NotificationBell';
import type { ApiNotification } from '@/types/api';

const mutateAsync = vi.fn();
const toast = { success: vi.fn(), error: vi.fn() };
vi.mock('@/lib/toast', () => ({ useToast: () => toast }));
vi.mock('@/lib/queries', () => ({ useSetProjectEmailSwitches: () => ({ mutateAsync, isPending: false }) }));
vi.setConfig({ testTimeout: 30_000 });

beforeEach(() => {
  vi.clearAllMocks();
  mutateAsync.mockResolvedValue({});
});

describe('the project manager\'s email switches', () => {
  it('start with the contractor and the team on, and the client side off', () => {
    render(<ProjectEmailSwitches project={{ id: 'p', emailClosingContractor: true, emailClosingClient: false, emailScheduled: true }} />);
    expect(screen.getByRole('switch', { name: /Email the contractor/ })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('switch', { name: /Email the client side/ })).toHaveAttribute('aria-checked', 'false');
    expect(screen.getByRole('switch', { name: /scheduled or cancelled/ })).toHaveAttribute('aria-checked', 'true');
  });

  it('treats a project that has never been set as the defaults', () => {
    render(<ProjectEmailSwitches project={{ id: 'p' }} />);
    expect(screen.getByRole('switch', { name: /Email the client side/ })).toHaveAttribute('aria-checked', 'false');
    expect(screen.getByRole('switch', { name: /Email the contractor/ })).toHaveAttribute('aria-checked', 'true');
  });

  it('switches the client side on, changing only that one', async () => {
    render(<ProjectEmailSwitches project={{ id: 'p', emailClosingContractor: true, emailClosingClient: false, emailScheduled: true }} />);
    await userEvent.setup({ delay: null }).click(screen.getByRole('switch', { name: /Email the client side/ }));
    expect(mutateAsync).toHaveBeenCalledWith({ closingToClient: true });
  });

  it('opens an inspection message on the inspection page', () => {
    const note = { id: '1', projectId: 'p1', projectSlug: 'karen', category: 'inspection', event: 'inspection.closed', entityType: 'site_visit', entityId: 'v9', title: 'Inspection closed', body: null, createdAt: '', readAt: null } as ApiNotification;
    expect(notificationHref(note)).toBe('/projects/karen/sim/v9');
  });
});
