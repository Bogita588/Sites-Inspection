import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ObservationEntry } from '@/components/sim/SimEntries';
import { AddPhotos } from '@/components/ui/AddPhotos';
import type { Observation } from '@/types/view';

const mutateAsync = vi.fn();
vi.mock('@/lib/queries', () => ({ useUploadEvidence: () => ({ mutateAsync }) }));
vi.mock('@/lib/upload-queue', async (original) => ({ ...(await original<object>()) }));
URL.createObjectURL = vi.fn(() => 'blob:preview');
URL.revokeObjectURL = vi.fn();

const photo = (name: string) => new File(['x'], name, { type: 'image/jpeg' });
const observation = { id: 'o1', reference: 'OBS-0001', description: 'Cracked lintel', version: 1, recordedBy: { fullName: 'Ann' }, recordedAt: '2026-11-14T10:00:00Z' } as unknown as Observation;

beforeEach(() => {
  mutateAsync.mockReset().mockResolvedValue({});
});

async function choose(files: File[]) {
  const user = userEvent.setup({ delay: null });
  render(<AddPhotos projectId="p" entityType="observation" entityId="o1" reference="OBS-0001" />);
  await user.click(screen.getByRole('button', { name: 'Add photos to OBS-0001' }));
  const gallery = document.querySelector<HTMLInputElement>('input[type=file][multiple]')!;
  await user.upload(gallery, files);
  return user;
}

describe('adding photos to a saved record', () => {
  it('uploads the chosen photos to that record, with their taglines, and closes', async () => {
    const files = [photo('one.jpg'), photo('two.jpg')];
    const user = await choose(files);
    await user.type(screen.getByLabelText('Tagline for one.jpg'), 'Crack at the lintel');
    await user.click(screen.getByRole('button', { name: 'Upload 2 photos' }));
    await waitFor(() => expect(mutateAsync).toHaveBeenCalledTimes(2));
    expect(mutateAsync).toHaveBeenCalledWith({ entityType: 'observation', entityId: 'o1', file: files[0] });
    const { getCaption } = await import('@/lib/photo-caption');
    expect(getCaption(files[0]!)).toBe('Crack at the lintel');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('keeps only the photos that failed, and says so, so they can be tried again', async () => {
    mutateAsync.mockImplementation((arg: { file: File }) => (arg.file.name === 'bad.jpg' ? Promise.reject(new Error('Storage is slow')) : Promise.resolve({})));
    const user = await choose([photo('good.jpg'), photo('bad.jpg')]);
    await user.click(screen.getByRole('button', { name: 'Upload 2 photos' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('1 of 2 photos did not upload');
    expect(screen.getByRole('button', { name: 'Upload photo' })).toBeInTheDocument();
    expect(screen.queryByText('good.jpg')).not.toBeInTheDocument();
  });
});

describe('the Add photos button on an entry', () => {
  it('shows only when it is given to the entry', () => {
    const { rerender } = render(<ul><ObservationEntry observation={observation} projectId="p" /></ul>);
    expect(screen.queryByRole('button', { name: /add photos/i })).not.toBeInTheDocument();
    rerender(<ul><ObservationEntry observation={observation} projectId="p" canAddPhotos /></ul>);
    expect(screen.getByRole('button', { name: 'Add photos to OBS-0001' })).toBeInTheDocument();
  });
});
