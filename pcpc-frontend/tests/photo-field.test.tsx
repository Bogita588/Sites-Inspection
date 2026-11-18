import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { PhotoField } from '@/components/ui/PhotoField';

// jsdom has no object URLs
URL.createObjectURL = vi.fn(() => 'blob:preview');
URL.revokeObjectURL = vi.fn();

const inputs = (container: HTMLElement) => container.querySelectorAll<HTMLInputElement>('input[type=file]');
const photo = (name: string) => new File(['x'], name, { type: 'image/jpeg' });

describe('PhotoField', () => {
  it('offers the camera and the gallery as separate choices, and the gallery takes several photos', () => {
    const { container } = render(<PhotoField label="Photo" files={[]} onChange={() => {}} />);
    expect(screen.getByRole('button', { name: /take photo/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /choose photos/i })).toBeInTheDocument();
    const [camera, gallery] = [...inputs(container)];
    expect(camera?.getAttribute('capture')).toBe('environment'); // opens the rear camera on a phone
    expect(gallery?.hasAttribute('capture')).toBe(false);
    expect(gallery?.multiple).toBe(true);
  });

  it('hands over every photo chosen at once', async () => {
    const onChange = vi.fn();
    const { container } = render(<PhotoField label="Photo" files={[]} onChange={onChange} />);
    const [a, b] = [photo('a.jpg'), photo('b.jpg')];
    await userEvent.setup().upload([...inputs(container)][1]!, [a, b]);
    expect(onChange).toHaveBeenCalledWith([a, b]);
  });

  it('adds to the photos already chosen, so a run of camera shots builds up', async () => {
    const onChange = vi.fn();
    const first = photo('first.jpg');
    const { container } = render(<PhotoField label="Photo" files={[first]} onChange={onChange} />);
    const next = photo('second.jpg');
    await userEvent.setup().upload([...inputs(container)][0]!, next);
    expect(onChange).toHaveBeenCalledWith([first, next]);
    expect(screen.getByRole('button', { name: /take another/i })).toBeInTheDocument();
  });

  it('refuses a file that is not a photo and says why, but keeps the valid photos chosen with it', async () => {
    const onChange = vi.fn();
    const { container } = render(<PhotoField label="Photo" files={[]} onChange={onChange} />);
    const good = photo('good.jpg');
    await userEvent.setup({ applyAccept: false }).upload([...inputs(container)][1]!, [good, new File(['x'], 'notes.pdf', { type: 'application/pdf' })]);
    expect(onChange).toHaveBeenCalledWith([good]);
    expect(await screen.findByRole('alert')).toHaveTextContent(/JPEG, PNG, WebP or HEIC/);
  });

  it('adds nothing when only a wrong file was chosen', async () => {
    const onChange = vi.fn();
    const { container } = render(<PhotoField label="Photo" files={[]} onChange={onChange} />);
    await userEvent.setup({ applyAccept: false }).upload([...inputs(container)][1]!, new File(['x'], 'notes.pdf', { type: 'application/pdf' }));
    expect(onChange).not.toHaveBeenCalled();
  });

  it('shows each chosen photo and lets any one be removed', async () => {
    const onChange = vi.fn();
    const [a, b] = [photo('column.jpg'), photo('slab.jpg')];
    render(<PhotoField label="Photo" files={[a, b]} onChange={onChange} />);
    expect(screen.getByText('column.jpg')).toBeInTheDocument();
    expect(screen.getByText('slab.jpg')).toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole('button', { name: 'Remove column.jpg' }));
    expect(onChange).toHaveBeenCalledWith([b]);
  });

  it('stops at the most it allows, and says so', async () => {
    const onChange = vi.fn();
    const have = [photo('1.jpg'), photo('2.jpg')];
    const { container } = render(<PhotoField label="Photo" files={have} onChange={onChange} max={3} />);
    const [x, y] = [photo('3.jpg'), photo('4.jpg')];
    await userEvent.setup().upload([...inputs(container)][1]!, [x, y]);
    expect(onChange).toHaveBeenCalledWith([...have, x]);
    expect(await screen.findByRole('alert')).toHaveTextContent(/up to 3 photos/i);
  });
});

describe('photo tagline', () => {
  it('keeps what is typed for a photo against that file, ready for the upload', async () => {
    const { getCaption } = await import('@/lib/photo-caption');
    const file = new File(['x'], 'one.jpg', { type: 'image/jpeg' });
    URL.createObjectURL = () => 'blob:x';
    URL.revokeObjectURL = () => {};
    render(<PhotoField label="Photos" files={[file]} onChange={() => {}} />);
    await userEvent.setup({ delay: null }).type(screen.getByLabelText('Tagline for one.jpg'), 'Cracked lintel');
    expect(getCaption(file)).toBe('Cracked lintel');
  });
});
