import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { RecentlyRemovedRecords, RemoveRecordButton } from '@/components/documents/RemoveRecordControls';
import type { Session } from '@/types/api';

const remove = vi.fn();
const restore = vi.fn();
let session: Session | null = null;
vi.mock('@/lib/session', () => ({ useOptionalSession: () => (session ? { session } : undefined) }));
vi.mock('@/lib/use-save', () => ({ useSave: () => async (work: () => Promise<unknown>) => void (await work()) }));
vi.mock('@/lib/queries', () => ({
  useRemoveRecord: () => ({ mutateAsync: remove }),
  useRestoreRecord: () => ({ mutateAsync: restore }),
  useRemovedRecords: () => ({ data: [{ kind: 'suggestion', id: 's1', reference: 'SUG-0001', description: 'Lighter paint', recordedByName: 'Cy Client', deletedAt: '2026-11-20T08:00:00Z' }], isPending: false, isError: false, refetch: vi.fn() }),
}));
vi.setConfig({ testTimeout: 30_000 });

const as = (permissions: string[]): Session => ({
  user: { userId: 'u', organisationId: 'o', email: 'a@x.test', fullName: 'A' },
  access: { systemRoles: [], systemPermissions: permissions, memberships: [] },
});
beforeEach(() => {
  remove.mockReset();
  restore.mockReset();
});

describe('removing an observation or suggestion', () => {
  it('shows nothing to people who may not edit the project', () => {
    session = as(['project:view']);
    render(<RemoveRecordButton projectId="p" kind="observation" id="o1" reference="OBS-0001" />);
    expect(screen.queryByRole('button', { name: /remove/i })).not.toBeInTheDocument();
  });

  it('asks a manager for a reason, then removes it', async () => {
    session = as(['project:edit']);
    const user = userEvent.setup({ delay: null });
    render(<RemoveRecordButton projectId="p" kind="observation" id="o1" reference="OBS-0001" />);
    await user.click(screen.getByRole('button', { name: 'Remove OBS-0001' }));
    expect(screen.getByRole('button', { name: 'Remove observation' })).toBeDisabled();
    await user.type(screen.getByLabelText(/^Why is it being removed/), 'Wrong project');
    await user.click(screen.getByRole('button', { name: 'Remove observation' }));
    await waitFor(() => expect(remove).toHaveBeenCalledWith({ kind: 'observation', id: 'o1', reason: 'Wrong project' }));
  });

  it('lists the removed ones and restores one', async () => {
    const user = userEvent.setup({ delay: null });
    render(<RecentlyRemovedRecords projectId="p" />);
    expect(screen.getByText(/Written by Cy Client/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Restore SUG-0001' }));
    await waitFor(() => expect(restore).toHaveBeenCalledWith({ kind: 'suggestion', id: 's1' }));
  });
});
