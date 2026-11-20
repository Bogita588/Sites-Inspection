import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { SketchField } from '@/components/ui/SketchField';
import { SketchPad } from '@/components/ui/SketchPad';

URL.createObjectURL = vi.fn(() => 'blob:sketch');
URL.revokeObjectURL = vi.fn();

const calls = vi.hoisted(() => ({ ops: [] as string[] }));
const context = {
  fillRect: () => calls.ops.push('fill'),
  drawImage: () => calls.ops.push('image'),
  clearRect: () => calls.ops.push('clear'),
  beginPath: () => undefined,
  moveTo: () => undefined,
  lineTo: () => undefined,
  stroke: () => calls.ops.push('line'),
  arc: () => undefined,
  fill: () => calls.ops.push('dot'),
  set globalCompositeOperation(value: string) { calls.ops.push(`op:${value}`); },
  fillStyle: '', strokeStyle: '', lineWidth: 0, lineCap: '', lineJoin: '',
};

beforeEach(() => {
  calls.ops = [];
  HTMLCanvasElement.prototype.getContext = (() => context) as never;
  HTMLCanvasElement.prototype.toBlob = function toBlob(callback: BlobCallback) { callback(new Blob(['png'], { type: 'image/png' })); };
  Object.defineProperty(HTMLCanvasElement.prototype, 'getBoundingClientRect', { configurable: true, value: () => ({ left: 0, top: 0, width: 800, height: 500 }) });
});

/** One stroke, as the browser sends it: down, a move, up. */
function draw(canvas: HTMLElement, pointerType = 'touch') {
  const at = (type: string, x: number, y: number) => {
    const event = new MouseEvent(type, { clientX: x, clientY: y, bubbles: true, cancelable: true, buttons: 1 });
    Object.assign(event, { pointerId: 1, pointerType, pressure: pointerType === 'pen' ? 0.5 : 0 });
    act(() => { canvas.dispatchEvent(event); });
  };
  at('pointerdown', 10, 10);
  at('pointermove', 60, 40);
  at('pointerup', 60, 40);
}

describe('the sketch pad', () => {
  it('offers the tools in words, and cannot be used until something is drawn', () => {
    render(<SketchPad position={1} onDone={vi.fn()} onCancel={vi.fn()} />);
    for (const name of ['Pen', 'Eraser', 'Black', 'Red', 'Blue', 'Thin', 'Bold', 'Undo', 'Clear', 'Cancel']) expect(screen.getByRole('button', { name })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Use this sketch' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Undo' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Pen' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('draws with a finger and hands back a PNG file named for the sketch', async () => {
    const onDone = vi.fn();
    const user = userEvent.setup({ delay: null });
    render(<SketchPad position={2} onDone={onDone} onCancel={vi.fn()} />);
    draw(screen.getByTestId('sketch-canvas'));
    await user.click(screen.getByRole('button', { name: 'Use this sketch' }));
    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1));
    const file = onDone.mock.calls[0]![0] as File;
    expect(file.name).toBe('sketch-2.png');
    expect(file.type).toBe('image/png');
    expect(calls.ops).toContain('line');
  });

  it('undoes the last stroke, and brings back a cleared sketch with Undo', async () => {
    const user = userEvent.setup({ delay: null });
    render(<SketchPad position={1} onDone={vi.fn()} onCancel={vi.fn()} />);
    const canvas = screen.getByTestId('sketch-canvas');
    draw(canvas);
    draw(canvas);
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    expect(screen.getByRole('button', { name: 'Use this sketch' })).toBeEnabled();
    await user.click(screen.getByRole('button', { name: 'Clear' }));
    expect(screen.getByRole('button', { name: 'Use this sketch' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    expect(screen.getByRole('button', { name: 'Use this sketch' })).toBeEnabled();
  });

  it('rubs out only the drawing, never the photo underneath', async () => {
    const user = userEvent.setup({ delay: null });
    render(<SketchPad position={1} onDone={vi.fn()} onCancel={vi.fn()} />);
    await user.click(screen.getByRole('button', { name: 'Eraser' }));
    draw(screen.getByTestId('sketch-canvas'));
    expect(calls.ops).toContain('op:destination-out');
  });

  it('ignores a palm once a pen has been used, and says so, until the person allows a finger', async () => {
    const user = userEvent.setup({ delay: null });
    render(<SketchPad position={1} onDone={vi.fn()} onCancel={vi.fn()} />);
    const canvas = screen.getByTestId('sketch-canvas');
    draw(canvas, 'pen');
    await user.click(screen.getByRole('button', { name: 'Clear' }));
    draw(canvas, 'touch');
    expect(screen.getByRole('status')).toHaveTextContent('touches from your hand are ignored');
    expect(screen.getByRole('button', { name: 'Use this sketch' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Draw with my finger too' }));
    draw(canvas, 'touch');
    expect(screen.getByRole('button', { name: 'Use this sketch' })).toBeEnabled();
  });

  it('asks before throwing away a drawing, and leaves at once when there is none', async () => {
    const onCancel = vi.fn();
    const user = userEvent.setup({ delay: null });
    const { unmount } = render(<SketchPad position={1} onDone={vi.fn()} onCancel={onCancel} />);
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onCancel).toHaveBeenCalledTimes(1);
    unmount();
    onCancel.mockClear();
    render(<SketchPad position={1} onDone={vi.fn()} onCancel={onCancel} />);
    draw(screen.getByTestId('sketch-canvas'));
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onCancel).not.toHaveBeenCalled();
    expect(screen.getByText(/Discard this sketch/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Keep drawing' }));
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.getByText(/Discard this sketch/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Discard' }));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('says plainly when a photo cannot be opened to draw on', async () => {
    vi.stubGlobal('createImageBitmap', () => Promise.reject(new Error('no')));
    render(<SketchPad background={new File(['x'], 'p.jpg', { type: 'image/jpeg' })} position={1} onDone={vi.fn()} onCancel={vi.fn()} />);
    expect(await screen.findByRole('alert')).toHaveTextContent('cannot be opened for sketching');
    vi.unstubAllGlobals();
  });
});

describe('the sketch field in a form', () => {
  it('adds a finished sketch to the list with a tagline box and lets it be taken off', async () => {
    const user = userEvent.setup({ delay: null });
    function Host() {
      const [files, setFiles] = useState<File[]>([]);
      return <SketchField files={files} onChange={setFiles} />;
    }
    render(<Host />);
    await user.click(screen.getByRole('button', { name: /Draw a sketch/ }));
    draw(screen.getByTestId('sketch-canvas'));
    await user.click(screen.getByRole('button', { name: 'Use this sketch' }));
    expect(await screen.findByLabelText('Tagline for sketch-1.png')).toHaveValue('Sketch');
    await user.click(screen.getByRole('button', { name: 'Remove sketch-1.png' }));
    expect(screen.queryByLabelText('Tagline for sketch-1.png')).not.toBeInTheDocument();
  });

  it('refuses a file that is not a photo to sketch on, even if the picker let it through', async () => {
    const user = userEvent.setup({ delay: null, applyAccept: false });
    render(<SketchField files={[]} onChange={vi.fn()} />);
    await user.upload(screen.getByTestId('sketch-photo'), new File(['x'], 'plan.pdf', { type: 'application/pdf' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Use a JPEG, PNG, WebP or HEIC photo.');
  });
});
