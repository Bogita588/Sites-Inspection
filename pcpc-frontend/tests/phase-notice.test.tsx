import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { PhaseNotice } from '@/components/projects/PhaseNotice';
import { PhaseNudge } from '@/components/projects/PhaseNudge';
import { dismissNudge, nudgeDismissed, phaseNotice } from '@/lib/phase-notice';
import type { ProjectPhase } from '@/types/api';

let phase: ProjectPhase = 'tendering';
let organisationRole = 'consultant';
const info = vi.fn();
vi.mock('@/lib/toast', () => ({ useToast: () => ({ info, success: vi.fn(), error: vi.fn() }) }));
vi.mock('@/lib/queries', () => ({ useProject: () => ({ data: { id: 'p1', lifecyclePhase: phase } }) }));
vi.mock('@/lib/session', () => ({
  useSession: () => ({ session: { user: {}, access: { systemRoles: [], systemPermissions: [], memberships: [{ projectId: 'p1', role: 'x', organisationRole, permissions: [] }] } } }),
}));

beforeEach(() => {
  window.localStorage.clear();
  window.sessionStorage.clear();
  info.mockClear();
  phase = 'tendering';
  organisationRole = 'consultant';
});

describe('what the phase says about recording site work', () => {
  it('is nothing for a project that is In Progress, Completed or anywhere that work is expected', () => {
    for (const p of ['in_progress', 'completed'] as const) expect(phaseNotice(p, 'x')).toBeNull();
  });

  it('is a reminder, not a block, for On Hold and for every phase before In Progress', () => {
    for (const p of ['design_stage', 'dr_submitted', 'tendering', 'pending_ter', 're_tendering', 'pending_ter_approval', 'on_hold'] as const) {
      expect(phaseNotice(p, 'x')?.tone, p).toBe('warning');
    }
  });

  it('says a closed project is read-only', () => {
    expect(phaseNotice('closed', 'Closed')).toMatchObject({ tone: 'closed', text: expect.stringMatching(/only be read/i) });
  });
});

describe('the notice across a project\'s pages', () => {
  it('gives PLENG the reminder as a short pop-up, once for the project, and leaves no banner on the page', () => {
    const { unmount } = render(<PhaseNotice projectId="p1" />);
    expect(info).toHaveBeenCalledTimes(1);
    expect(info).toHaveBeenCalledWith(expect.stringContaining('in Tendering, not yet In Progress'));
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    unmount();
    render(<PhaseNotice projectId="p1" />);
    expect(info).toHaveBeenCalledTimes(1);
  });

  it('keeps the reminder from the contractor and the client', () => {
    organisationRole = 'contractor';
    render(<PhaseNotice projectId="p1" />);
    expect(info).not.toHaveBeenCalled();
  });

  it('shows a closed project to everybody, as an alert', () => {
    phase = 'closed';
    organisationRole = 'client';
    render(<PhaseNotice projectId="p1" />);
    expect(screen.getByRole('alert')).toHaveTextContent(/closed/i);
    expect(info).not.toHaveBeenCalled();
  });

  it('shows nothing when the project is In Progress', () => {
    phase = 'in_progress';
    render(<PhaseNotice projectId="p1" />);
    expect(info).not.toHaveBeenCalled();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});

describe('the suggestion for the project manager', () => {
  const nudge = { suggestedPhase: 'in_progress' as const, reason: 'Site work has been recorded, but the project is not yet In Progress.' };

  it('says why, and opens the form on "Change phase"', async () => {
    const onChange = vi.fn();
    render(<PhaseNudge projectId="p1" nudge={nudge} onChange={onChange} />);
    expect(screen.getByText('Should this project be In Progress?')).toBeInTheDocument();
    expect(screen.getByText(/Site work has been recorded/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Change phase' }));
    expect(onChange).toHaveBeenCalled();
  });

  it('goes away on "Not now" and stays away for that suggestion, but not for a different one', async () => {
    const { unmount } = render(<PhaseNudge projectId="p1" nudge={nudge} onChange={() => {}} />);
    await userEvent.click(screen.getByRole('button', { name: 'Not now' }));
    expect(screen.queryByRole('region', { name: 'Phase suggestion' })).not.toBeInTheDocument();
    expect(nudgeDismissed('p1', 'in_progress')).toBe(true);
    unmount();
    render(<PhaseNudge projectId="p1" nudge={nudge} onChange={() => {}} />);
    expect(screen.queryByRole('region', { name: 'Phase suggestion' })).not.toBeInTheDocument();
    expect(nudgeDismissed('p1', 'completed')).toBe(false);
    expect(nudgeDismissed('p2', 'in_progress')).toBe(false);
  });

  it('shows nothing when there is no suggestion', () => {
    render(<PhaseNudge projectId="p1" nudge={null} onChange={() => {}} />);
    expect(screen.queryByRole('region', { name: 'Phase suggestion' })).not.toBeInTheDocument();
  });

  it('carries on when the browser cannot remember', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked'); });
    expect(() => dismissNudge('p1', 'completed')).not.toThrow();
    vi.restoreAllMocks();
  });
});
