import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { FileGallery } from '@/components/ui/FileGallery';
import type { ApiAttachment } from '@/types/api';

vi.mock('@/components/ui/AttachmentImage', () => ({ AttachmentImage: () => <span data-testid="img" /> }));

const file = (over: Partial<ApiAttachment> = {}): ApiAttachment => ({ id: 'f1', originalFilename: 'wrong.jpg', mimeType: 'image/jpeg', uploadedBy: 'u1', ...over }) as ApiAttachment;

describe('taking a file back', () => {
  it('shows no remove button unless the screen allows it', () => {
    render(<FileGallery projectId="p1" files={[file()]} />);
    expect(screen.queryByRole('button', { name: /remove/i })).toBeNull();
  });

  it('offers a remove button on each file and hands the chosen one back', async () => {
    const onRemove = vi.fn();
    render(<FileGallery projectId="p1" files={[file(), file({ id: 'f2', originalFilename: 'right.pdf', mimeType: 'application/pdf' })]} onRemove={onRemove} />);
    expect(screen.getAllByRole('button', { name: /^remove/i })).toHaveLength(2);
    await userEvent.setup({ delay: null }).click(screen.getByRole('button', { name: 'Remove wrong.jpg' }));
    expect(onRemove).toHaveBeenCalledWith(expect.objectContaining({ id: 'f1' }));
  });
});
