import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { FolderFiles } from '@/components/documents/FolderFiles';

const takeDown = vi.fn();
const restore = vi.fn();
let removed: unknown[] = [];
vi.mock('@/lib/queries', () => ({
  useFileFolders: () => ({ data: [{ key: 'observations', count: 1 }], isPending: false, isError: false }),
  useApiSiteVisits: () => ({ data: [] }),
  useFolderFiles: () => ({ data: { items: [{ id: 'a1', originalFilename: 'slab.jpg', mimeType: 'application/pdf', sizeBytes: 10, createdAt: '2026-11-10T08:00:00Z', record: { type: 'observation', id: 'o1', reference: 'OBS-0001', label: 'Cracks', visitId: null } }], total: 1 }, isPending: false, isError: false }),
  useRemovedFiles: () => ({ data: removed, isPending: false, isError: false, refetch: vi.fn() }),
  useTakeDownFile: () => ({ mutateAsync: takeDown }),
  useRestoreFile: () => ({ mutateAsync: restore }),
  useRemovedRecords: () => ({ data: [], isPending: false, isError: false, refetch: vi.fn() }),
  useRestoreRecord: () => ({ mutateAsync: vi.fn() }),
}));
vi.mock('@/lib/use-save', () => ({ useSave: () => async (work: () => Promise<unknown>) => void (await work()) }));
vi.mock('next/link', () => ({ default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a> }));
vi.setConfig({ testTimeout: 30_000 });

beforeEach(() => {
  takeDown.mockReset();
  restore.mockReset();
  removed = [{ id: 'r1', originalFilename: 'old.jpg', uploadedByName: 'Cy Contractor', deletedAt: '2026-11-20T08:00:00Z', restorableUntil: '2026-12-20T08:00:00Z' }];
});

describe('removing and restoring files', () => {
  it('offers Remove only to managers, and asks for a reason first', async () => {
    const user = userEvent.setup({ delay: null });
    const first = render(<FolderFiles projectId="p" />);
    await user.click(screen.getByRole('button', { name: /observation photos/i }));
    expect(screen.queryByRole('button', { name: /^Remove/ })).not.toBeInTheDocument();
    first.unmount();

    render(<FolderFiles projectId="p" canRemove />);
    await user.click(screen.getByRole('button', { name: /observation photos/i }));
    await user.click(screen.getByRole('button', { name: 'Remove slab.jpg' }));
    expect(screen.getByRole('button', { name: 'Remove file' })).toBeDisabled();
    await user.type(screen.getByLabelText(/^Why is it being removed/), 'Wrong site');
    await user.click(screen.getByRole('button', { name: 'Remove file' }));
    await waitFor(() => expect(takeDown).toHaveBeenCalledWith({ id: 'a1', reason: 'Wrong site' }));
  });

  it('lists the recently removed and restores one', async () => {
    const user = userEvent.setup({ delay: null });
    render(<FolderFiles projectId="p" canRemove />);
    await user.click(screen.getByRole('button', { name: 'Recently removed' }));
    expect(screen.getByText(/Attached by Cy Contractor/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Restore old.jpg' }));
    await waitFor(() => expect(restore).toHaveBeenCalledWith({ id: 'r1' }));
  });
});
