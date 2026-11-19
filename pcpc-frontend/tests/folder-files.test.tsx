import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { FolderFiles } from '@/components/documents/FolderFiles';

const useFolderFiles = vi.fn();
vi.mock('@/lib/queries', () => ({
  useFileFolders: () => ({ data: [{ key: 'observations', count: 2 }, { key: 'reports_contractor', count: 0 }], isPending: false, isError: false }),
  useApiSiteVisits: () => ({ data: [{ id: 'v1', reference: 'SV-0001', purpose: 'Slab check' }] }),
  useFolderFiles: (...args: unknown[]) => useFolderFiles(...args),
}));
vi.mock('@/components/ui/AttachmentImage', () => ({ AttachmentImage: () => null }));
vi.mock('next/link', () => ({ default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a> }));
vi.setConfig({ testTimeout: 30_000 });

const file = { id: 'a1', originalFilename: 'slab.jpg', mimeType: 'image/jpeg', sizeBytes: 10, createdAt: '2026-11-10T08:00:00Z', record: { type: 'observation', id: 'o1', reference: 'OBS-0001', label: 'Cracks', visitId: 'v1' } };

beforeEach(() => {
  useFolderFiles.mockReset();
  useFolderFiles.mockReturnValue({ data: { items: [file], total: 1 }, isPending: false, isError: false });
});

describe('the Docs folders', () => {
  it('list each folder with its count, and open one to show its files with a link to the record', async () => {
    const user = userEvent.setup({ delay: null });
    render(<FolderFiles projectId="p" />);
    expect(screen.getByRole('button', { name: /observation photos/i })).toHaveTextContent('2 files');
    await user.click(screen.getByRole('button', { name: /observation photos/i }));
    const files = screen.getByRole('list', { name: 'Files' });
    expect(within(files).getByRole('link', { name: /OBS-0001/ })).toHaveAttribute('href', '/projects/p/sim/observations');
    expect(useFolderFiles).toHaveBeenLastCalledWith('p', 'observations', {}, 60);
  });

  it('filters observation photos by inspection and day, and goes back to the folders', async () => {
    const user = userEvent.setup({ delay: null });
    render(<FolderFiles projectId="p" />);
    await user.click(screen.getByRole('button', { name: /observation photos/i }));
    await user.selectOptions(screen.getByLabelText('Inspection'), 'v1');
    expect(useFolderFiles).toHaveBeenLastCalledWith('p', 'observations', { visitId: 'v1' }, 60);
    await user.click(screen.getByRole('button', { name: /all folders/i }));
    expect(screen.getByRole('list', { name: 'Folders' })).toBeInTheDocument();
  });

  it('says so when a folder is empty, and offers no filters outside observations', async () => {
    useFolderFiles.mockReturnValue({ data: { items: [], total: 0 }, isPending: false, isError: false });
    const user = userEvent.setup({ delay: null });
    render(<FolderFiles projectId="p" />);
    await user.click(screen.getByRole('button', { name: /reports from the contractor/i }));
    expect(screen.getByText('No files here')).toBeInTheDocument();
    expect(screen.queryByLabelText('Inspection')).toBeNull();
  });
});
