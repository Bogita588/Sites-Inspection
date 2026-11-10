import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { PhotoField } from '@/components/ui/PhotoField';

// jsdom has no object URLs
URL.createObjectURL = vi.fn(() => 'blob:preview');
URL.revokeObjectURL = vi.fn();

const inputs = (container: HTMLElement) => container.querySelectorAll<HTMLInputElement>('input[type=file]');

describe('PhotoField', () => {
  it('offers the camera and the gallery as separate choices', () => {
    const { container } = render(<PhotoField label="Photo" file={null} onChange={() => {}} />);
    expect(screen.getByRole('button', { name: /take photo/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /choose photo/i })).toBeInTheDocument();
    const [camera, gallery] = [...inputs(container)];
    expect(camera?.getAttribute('capture')).toBe('environment'); // opens the rear camera on a phone
    expect(gallery?.hasAttribute('capture')).toBe(false);
  });

  it('hands over a valid photo', async () => {
    const onChange = vi.fn();
    const { container } = render(<PhotoField label="Photo" file={null} onChange={onChange} />);
    const photo = new File(['x'], 'column.jpg', { type: 'image/jpeg' });
    await userEvent.setup().upload([...inputs(container)][1]!, photo);
    expect(onChange).toHaveBeenCalledWith(photo);
  });

  it('refuses a file that is not a photo, and says why', async () => {
    const onChange = vi.fn();
    const { container } = render(<PhotoField label="Photo" file={null} onChange={onChange} />);
    await userEvent.setup({ applyAccept: false }).upload([...inputs(container)][1]!, new File(['x'], 'notes.pdf', { type: 'application/pdf' }));
    expect(onChange).not.toHaveBeenCalled();
    expect(await screen.findByRole('alert')).toHaveTextContent(/JPEG, PNG, WebP or HEIC/);
  });

  it('shows the chosen photo and lets it be removed', async () => {
    const onChange = vi.fn();
    render(<PhotoField label="Photo" file={new File(['x'], 'column.jpg', { type: 'image/jpeg' })} onChange={onChange} />);
    expect(screen.getByText('column.jpg')).toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole('button', { name: /remove photo/i }));
    expect(onChange).toHaveBeenCalledWith(null);
  });
});
