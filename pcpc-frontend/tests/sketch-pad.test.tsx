import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { SketchField } from '@/components/ui/SketchField';
import { SketchPad } from '@/components/ui/SketchPad';
import { PdfProblem } from '@/lib/pdf-pages';

URL.createObjectURL = vi.fn(() => 'blob:sketch');
URL.revokeObjectURL = vi.fn();

const calls = vi.hoisted(() => ({ ops: [] as string[], drawn: [] as { op: string; args: unknown[] }[] }));
const pdfs = vi.hoisted(() => ({ open: vi.fn() }));
vi.mock('@/lib/pdf-pages', async (original) => ({ ...(await original<Record<string, unknown>>()), openPdf: pdfs.open }));
/** A drawing surface that remembers what it was asked to do. */
const context = new Proxy(
  {},
  {
    get: (_target, name: string) => (...args: unknown[]) => {
      calls.ops.push(name);
      calls.drawn.push({ op: name, args });
    },
    set: (_target, name: string, value: unknown) => {
      if (name === 'globalCompositeOperation') calls.ops.push(`op:${String(value)}`);
      return true;
    },
  },
);

beforeEach(() => {
  calls.ops = [];
  calls.drawn = [];
  HTMLCanvasElement.prototype.getContext = (() => context) as never;
  HTMLCanvasElement.prototype.toBlob = function toBlob(callback: BlobCallback) { callback(new Blob(['png'], { type: 'image/png' })); };
  Object.defineProperty(HTMLCanvasElement.prototype, 'getBoundingClientRect', { configurable: true, value: () => ({ left: 0, top: 0, width: 800, height: 500 }) });
  vi.stubGlobal('createImageBitmap', () => Promise.resolve({ width: 4000, height: 3000, close: () => undefined }));
});

let nextPointer = 1;
/** One pointer event, as the browser sends it. */
function send(canvas: HTMLElement, type: string, x: number, y: number, pointerId: number, pointerType = 'touch', extra: object = {}) {
  const event = new MouseEvent(type, { clientX: x, clientY: y, bubbles: true, cancelable: true, buttons: 1 });
  Object.assign(event, { pointerId, pointerType, pressure: pointerType === 'pen' ? 0.5 : 0, ...extra });
  act(() => { canvas.dispatchEvent(event); });
}
/** One stroke: down, a move, up. */
function draw(canvas: HTMLElement, pointerType = 'touch', from = { x: 10, y: 10 }, to = { x: 60, y: 40 }) {
  const id = nextPointer++;
  send(canvas, 'pointerdown', from.x, from.y, id, pointerType);
  send(canvas, 'pointermove', to.x, to.y, id, pointerType);
  send(canvas, 'pointerup', to.x, to.y, id, pointerType);
}
const board = () => screen.getByTestId('sketch-canvas');

describe('the sketch board', () => {
  it('offers the tools in words, and cannot be used until something is drawn', () => {
    render(<SketchPad position={1} onDone={vi.fn()} onCancel={vi.fn()} />);
    for (const name of ['Draw', 'Eraser', 'Move sheets', 'Move view', 'Add', 'Undo', 'Redo', 'Clear', 'Cancel', 'Fit', 'Zoom in', 'Zoom out']) expect(screen.getByRole('button', { name })).toBeInTheDocument();
    for (const name of ['Pen', 'Pencil', 'Marker', 'Highlighter', 'Charcoal', 'Colour: Black']) expect(screen.getByRole('button', { name })).toBeInTheDocument();
    // Only the colour in hand shows; the palette opens on request.
    expect(screen.queryByRole('button', { name: 'Red' })).toBeNull();
    expect(screen.queryByLabelText('Choose any colour')).toBeNull();
    expect(screen.getByLabelText('Brush size')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Use this sketch' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Undo' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Draw' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText(/Draw anywhere, or press Add/)).toBeInTheDocument();
  });

  it('draws on the empty board and hands back a PNG file named for the sketch', async () => {
    const onDone = vi.fn();
    const user = userEvent.setup({ delay: null });
    render(<SketchPad position={2} onDone={onDone} onCancel={vi.fn()} />);
    draw(board());
    expect(screen.queryByText(/Draw anywhere/)).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Use this sketch' }));
    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1));
    const file = onDone.mock.calls[0]![0] as File;
    expect(file.name).toBe('sketch-2.png');
    expect(file.type).toBe('image/png');
    expect(calls.ops).toContain('stroke');
  });

  it('lays every tool out in wrapping rows, with nothing to drag sideways, and shows only the colour in hand', () => {
    render(<SketchPad position={1} onDone={vi.fn()} onCancel={vi.fn()} />);
    const panel = screen.getByRole('group', { name: 'Tool' }).parentElement!.parentElement!;
    expect(panel.querySelector('.overflow-x-auto')).toBeNull();
    expect(screen.getByRole('group', { name: 'Brush' }).className).toMatch(/flex-wrap/);
    expect(screen.queryByRole('group', { name: 'Colour' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Colour: Black' })).toHaveAttribute('aria-expanded', 'false');
  });

  it('draws with the chosen colour, including one picked from the full colour box', async () => {
    const user = userEvent.setup({ delay: null });
    render(<SketchPad position={1} onDone={vi.fn()} onCancel={vi.fn()} />);
    await user.click(screen.getByRole('button', { name: 'Colour: Black' }));
    for (const name of ['Black', 'Red', 'Blue', 'Yellow']) expect(screen.getByRole('button', { name })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Red' }));
    expect(screen.queryByRole('button', { name: 'Red' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Colour: Red' }));
    expect(screen.getByRole('button', { name: 'Red' })).toHaveAttribute('aria-pressed', 'true');
    draw(board());
    expect(calls.drawn.some((entry) => entry.op === 'stroke')).toBe(true);
    fireEvent.change(screen.getByLabelText('Choose any colour'), { target: { value: '#12ab34' } });
    expect(screen.getByLabelText('Choose any colour')).toHaveValue('#12ab34');
    await user.click(screen.getByRole('button', { name: 'Done' }));
    draw(board());
    await user.click(screen.getByRole('button', { name: /^Colour/ }));
    expect(await screen.findByRole('button', { name: 'Recent colour #12ab34' })).toBeInTheDocument();
  });

  it('draws pencil and charcoal as grain, and the highlighter on a spare layer put down at once', async () => {
    const user = userEvent.setup({ delay: null });
    render(<SketchPad position={1} onDone={vi.fn()} onCancel={vi.fn()} />);
    await user.click(screen.getByRole('button', { name: 'Pencil' }));
    draw(board());
    expect(calls.ops).toContain('fillRect');
    calls.ops = [];
    await user.click(screen.getByRole('button', { name: 'Highlighter' }));
    expect(screen.getByRole('button', { name: 'Highlighter' })).toHaveAttribute('aria-pressed', 'true');
    draw(board());
    expect(calls.ops).toContain('drawImage');
    expect(screen.getByRole('button', { name: 'Use this sketch' })).toBeEnabled();
  });

  it('changes the brush size', () => {
    render(<SketchPad position={1} onDone={vi.fn()} onCancel={vi.fn()} />);
    fireEvent.change(screen.getByLabelText('Brush size'), { target: { value: '30' } });
    expect(screen.getByLabelText('Brush size')).toHaveValue('30');
  });

  it('undoes and redoes, and brings back a cleared sketch with Undo', async () => {
    const user = userEvent.setup({ delay: null });
    render(<SketchPad position={1} onDone={vi.fn()} onCancel={vi.fn()} />);
    draw(board());
    draw(board());
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    expect(screen.getByRole('button', { name: 'Redo' })).toBeEnabled();
    await user.click(screen.getByRole('button', { name: 'Redo' }));
    expect(screen.getByRole('button', { name: 'Redo' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Clear' }));
    expect(screen.getByRole('button', { name: 'Use this sketch' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    expect(screen.getByRole('button', { name: 'Use this sketch' })).toBeEnabled();
  });

  it('offers four eraser sizes, and rubs out only the drawing, never a photo underneath', async () => {
    const user = userEvent.setup({ delay: null });
    render(<SketchPad position={1} onDone={vi.fn()} onCancel={vi.fn()} />);
    await user.click(screen.getByRole('button', { name: 'Eraser' }));
    for (const name of ['Small', 'Medium', 'Large', 'Extra large']) expect(screen.getByRole('button', { name })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Extra large' }));
    expect(screen.getByRole('button', { name: 'Extra large' })).toHaveAttribute('aria-pressed', 'true');
    draw(board());
    expect(calls.ops).toContain('op:destination-out');
    const wide = calls.drawn.filter((entry) => entry.op === 'arc' || entry.op === 'stroke').length;
    expect(wide).toBeGreaterThan(0);
  });

  it('ignores a palm once a pen has been used and lets fingers look around instead, until the person allows a finger', async () => {
    const user = userEvent.setup({ delay: null });
    render(<SketchPad position={1} onDone={vi.fn()} onCancel={vi.fn()} />);
    draw(board(), 'pen');
    await user.click(screen.getByRole('button', { name: 'Clear' }));
    draw(board(), 'touch');
    expect(screen.getByRole('status')).toHaveTextContent('your fingers look around the board instead of drawing');
    expect(screen.getByRole('button', { name: 'Use this sketch' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Draw with my finger too' }));
    draw(board(), 'touch');
    expect(screen.getByRole('button', { name: 'Use this sketch' })).toBeEnabled();
  });

  it('takes back a stroke that began when a second finger came down to zoom', () => {
    render(<SketchPad position={1} onDone={vi.fn()} onCancel={vi.fn()} />);
    send(board(), 'pointerdown', 100, 100, 41);
    send(board(), 'pointermove', 120, 120, 41);
    send(board(), 'pointerdown', 300, 300, 42);
    send(board(), 'pointermove', 400, 400, 42);
    send(board(), 'pointerup', 400, 400, 42);
    send(board(), 'pointerup', 120, 120, 41);
    expect(screen.getByRole('button', { name: 'Use this sketch' })).toBeDisabled();
  });

  it('zooms with the buttons, the wheel and Fit without losing the drawing', async () => {
    const user = userEvent.setup({ delay: null });
    render(<SketchPad position={1} onDone={vi.fn()} onCancel={vi.fn()} />);
    draw(board());
    await user.click(screen.getByRole('button', { name: 'Zoom in' }));
    await user.click(screen.getByRole('button', { name: 'Zoom out' }));
    await user.click(screen.getByRole('button', { name: 'Fit' }));
    act(() => { board().dispatchEvent(new WheelEvent('wheel', { deltaY: -120, clientX: 200, clientY: 200, cancelable: true, bubbles: true })); });
    expect(screen.getByRole('button', { name: 'Use this sketch' })).toBeEnabled();
  });

  it('looks around with Move view without drawing', async () => {
    const user = userEvent.setup({ delay: null });
    render(<SketchPad position={1} onDone={vi.fn()} onCancel={vi.fn()} />);
    await user.click(screen.getByRole('button', { name: 'Move view' }));
    draw(board());
    expect(screen.getByRole('button', { name: 'Use this sketch' })).toBeDisabled();
  });

  it('asks before throwing away work, and leaves at once when there is none', async () => {
    const onCancel = vi.fn();
    const user = userEvent.setup({ delay: null });
    const { unmount } = render(<SketchPad position={1} onDone={vi.fn()} onCancel={onCancel} />);
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onCancel).toHaveBeenCalledTimes(1);
    unmount();
    onCancel.mockClear();
    render(<SketchPad position={1} onDone={vi.fn()} onCancel={onCancel} />);
    draw(board());
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onCancel).not.toHaveBeenCalled();
    expect(screen.getByText(/Discard this sketch/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Keep drawing' }));
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.getByText(/Discard this sketch/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Discard' }));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });
});

describe('sheets and photos on the board', () => {
  it('adds a blank sheet, which can be removed until it is drawn on, and is then fixed', async () => {
    const user = userEvent.setup({ delay: null });
    render(<SketchPad position={1} onDone={vi.fn()} onCancel={vi.fn()} />);
    await user.click(screen.getByRole('button', { name: 'Add' }));
    await user.click(screen.getByRole('button', { name: 'Blank sheet' }));
    expect(screen.getByRole('button', { name: 'Move sheets' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText('Sheet chosen.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Remove sheet' }));
    expect(screen.queryByText('Sheet chosen.')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Add' }));
    await user.click(screen.getByRole('button', { name: 'Blank sheet' }));
    await user.click(screen.getByRole('button', { name: 'Draw' }));
    draw(board(), 'touch', { x: 300, y: 200 }, { x: 400, y: 260 });
    await user.click(screen.getByRole('button', { name: 'Move sheets' }));
    const id = nextPointer++;
    send(board(), 'pointerdown', 400, 250, id);
    send(board(), 'pointerup', 400, 250, id);
    expect(screen.getByRole('status')).toHaveTextContent('fixed because you have drawn');
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    send(board(), 'pointerdown', 400, 250, id + 100);
    send(board(), 'pointerup', 400, 250, id + 100);
    expect(screen.getByRole('button', { name: 'Remove sheet' })).toBeEnabled();
  });

  it('adds a photo from the camera or gallery and draws on it', async () => {
    const onDone = vi.fn();
    const user = userEvent.setup({ delay: null });
    render(<SketchPad position={1} onDone={onDone} onCancel={vi.fn()} />);
    await user.click(screen.getByRole('button', { name: 'Add' }));
    await user.upload(screen.getByTestId('sketch-photo'), new File(['x'], 'site.jpg', { type: 'image/jpeg' }));
    expect(await screen.findByText('Photo chosen.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Draw' }));
    draw(board());
    await user.click(screen.getByRole('button', { name: 'Use this sketch' }));
    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1));
    expect(calls.ops).toContain('drawImage');
  });

  it('puts a second photo beside the first', async () => {
    const user = userEvent.setup({ delay: null });
    render(<SketchPad position={1} onDone={vi.fn()} onCancel={vi.fn()} />);
    for (const name of ['a.jpg', 'b.jpg']) {
      await user.click(screen.getByRole('button', { name: 'Add' }));
      await user.upload(screen.getByTestId('sketch-photo'), new File(['x'], name, { type: 'image/jpeg' }));
      await screen.findByText('Photo chosen.');
    }
    expect(screen.getByRole('button', { name: 'Remove photo' })).toBeEnabled();
  });

  it('says plainly when a photo cannot be opened, and when it is not a photo', async () => {
    const user = userEvent.setup({ delay: null, applyAccept: false });
    vi.stubGlobal('createImageBitmap', () => Promise.reject(new Error('no')));
    render(<SketchPad position={1} onDone={vi.fn()} onCancel={vi.fn()} />);
    await user.click(screen.getByRole('button', { name: 'Add' }));
    await user.upload(screen.getByTestId('sketch-photo'), new File(['x'], 'p.jpg', { type: 'image/jpeg' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('could not be opened');
    await user.upload(screen.getByTestId('sketch-photo'), new File(['x'], 'plan.pdf', { type: 'application/pdf' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Use a JPEG, PNG, WebP or HEIC photo.');
  });
});

const pdfFile = () => new File(['%PDF'], 'plan.pdf', { type: 'application/pdf' });
const fakePdf = (pages: number) => ({
  pages,
  render: vi.fn(async () => ({ width: 1700, height: 2400, close: () => undefined })),
  close: vi.fn(),
});

describe('PDF pages on the board', () => {
  it('puts the only page of a one-page PDF on the board straight away', async () => {
    const user = userEvent.setup({ delay: null });
    const doc = fakePdf(1);
    pdfs.open.mockResolvedValue(doc);
    render(<SketchPad position={1} onDone={vi.fn()} onCancel={vi.fn()} />);
    await user.click(screen.getByRole('button', { name: 'Add' }));
    await user.upload(screen.getByTestId('sketch-pdf'), pdfFile());
    expect(await screen.findByText('PDF page chosen.')).toBeInTheDocument();
    expect(doc.render).toHaveBeenCalledWith(1, 2400);
    expect(doc.close).toHaveBeenCalled();
  });

  it('lets a page be chosen from a longer PDF, and puts that page on the board', async () => {
    const user = userEvent.setup({ delay: null });
    const doc = fakePdf(5);
    pdfs.open.mockResolvedValue(doc);
    render(<SketchPad position={1} onDone={vi.fn()} onCancel={vi.fn()} />);
    await user.click(screen.getByRole('button', { name: 'Add' }));
    await user.upload(screen.getByTestId('sketch-pdf'), pdfFile());
    expect(await screen.findByRole('dialog', { name: 'Choose a page' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Next page' }));
    expect(screen.getByLabelText('Page number')).toHaveValue(2);
    await user.click(screen.getByRole('button', { name: 'Use page 2' }));
    expect(await screen.findByText('PDF page chosen.')).toBeInTheDocument();
    expect(doc.render).toHaveBeenLastCalledWith(2, 2400);
    expect(screen.queryByRole('dialog', { name: 'Choose a page' })).not.toBeInTheDocument();
  });

  it('can be left without choosing a page', async () => {
    const user = userEvent.setup({ delay: null });
    const doc = fakePdf(3);
    pdfs.open.mockResolvedValue(doc);
    render(<SketchPad position={1} onDone={vi.fn()} onCancel={vi.fn()} />);
    await user.click(screen.getByRole('button', { name: 'Add' }));
    await user.upload(screen.getByTestId('sketch-pdf'), pdfFile());
    await screen.findByRole('dialog', { name: 'Choose a page' });
    await user.click(within(screen.getByRole('dialog', { name: 'Choose a page' })).getByRole('button', { name: 'Cancel' }));
    expect(doc.close).toHaveBeenCalled();
    expect(screen.queryByText('PDF page chosen.')).not.toBeInTheDocument();
  });

  it('says plainly when a PDF has a password, is damaged, or is not a PDF', async () => {
    const user = userEvent.setup({ delay: null, applyAccept: false });
    render(<SketchPad position={1} onDone={vi.fn()} onCancel={vi.fn()} />);
    await user.click(screen.getByRole('button', { name: 'Add' }));
    pdfs.open.mockRejectedValueOnce(new PdfProblem('password'));
    await user.upload(screen.getByTestId('sketch-pdf'), pdfFile());
    expect(await screen.findByRole('alert')).toHaveTextContent('protected with a password');
    pdfs.open.mockRejectedValueOnce(new Error('boom'));
    await user.upload(screen.getByTestId('sketch-pdf'), pdfFile());
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('could not be opened'));
    await user.upload(screen.getByTestId('sketch-pdf'), new File(['x'], 'photo.jpg', { type: 'image/jpeg' }));
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Choose a PDF file.'));
  });

  it('sketches over a PDF page and saves it', async () => {
    const onDone = vi.fn();
    const user = userEvent.setup({ delay: null });
    pdfs.open.mockResolvedValue(fakePdf(1));
    render(<SketchPad position={1} onDone={onDone} onCancel={vi.fn()} />);
    await user.click(screen.getByRole('button', { name: 'Add' }));
    await user.upload(screen.getByTestId('sketch-pdf'), pdfFile());
    await screen.findByText('PDF page chosen.');
    await user.click(screen.getByRole('button', { name: 'Draw' }));
    draw(board(), 'touch', { x: 380, y: 200 }, { x: 420, y: 260 });
    await user.click(screen.getByRole('button', { name: 'Use this sketch' }));
    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1));
  });
});

describe('cropping', () => {
  it('cuts a photo down to the frame, and the saved sketch shows only that part', async () => {
    const onDone = vi.fn();
    const user = userEvent.setup({ delay: null });
    render(<SketchPad position={1} onDone={onDone} onCancel={vi.fn()} />);
    await user.click(screen.getByRole('button', { name: 'Add' }));
    await user.upload(screen.getByTestId('sketch-photo'), new File(['x'], 'site.jpg', { type: 'image/jpeg' }));
    await screen.findByText('Photo chosen.');
    await user.click(screen.getByRole('button', { name: 'Crop' }));
    expect(screen.getByRole('button', { name: 'Apply crop' })).toBeInTheDocument();
    // The photo's left edge is at about x = 99 on this screen; drag it inward.
    send(board(), 'pointerdown', 99, 250, 901);
    send(board(), 'pointermove', 200, 250, 901);
    send(board(), 'pointerup', 200, 250, 901);
    await user.click(screen.getByRole('button', { name: 'Apply crop' }));
    expect(screen.queryByRole('button', { name: 'Apply crop' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Draw' }));
    draw(board(), 'touch', { x: 400, y: 250 }, { x: 450, y: 260 });
    calls.drawn = [];
    await user.click(screen.getByRole('button', { name: 'Use this sketch' }));
    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1));
    const photo = calls.drawn.find((entry) => entry.op === 'drawImage' && entry.args.length === 9 && (entry.args[0] as { width?: number }).width === 4000);
    expect(photo).toBeTruthy();
    expect(photo!.args[1] as number).toBeGreaterThan(400);
    expect(photo!.args[3] as number).toBeLessThan(3600);
  });

  it('leaves the photo whole when the crop is cancelled, and fixes a drawn-on photo so it cannot be cropped', async () => {
    const user = userEvent.setup({ delay: null });
    render(<SketchPad position={1} onDone={vi.fn()} onCancel={vi.fn()} />);
    await user.click(screen.getByRole('button', { name: 'Add' }));
    await user.upload(screen.getByTestId('sketch-photo'), new File(['x'], 'site.jpg', { type: 'image/jpeg' }));
    await screen.findByText('Photo chosen.');
    await user.click(screen.getByRole('button', { name: 'Crop' }));
    await user.click(screen.getByRole('button', { name: 'Cancel crop' }));
    expect(screen.getByRole('button', { name: 'Crop' })).toBeEnabled();
    await user.click(screen.getByRole('button', { name: 'Draw' }));
    draw(board());
    await user.click(screen.getByRole('button', { name: 'Move sheets' }));
    send(board(), 'pointerdown', 400, 250, 902);
    send(board(), 'pointerup', 400, 250, 902);
    expect(screen.getByRole('button', { name: 'Crop' })).toBeDisabled();
  });
});

describe('the sketch field in a form', () => {
  it('opens the board from one button, adds a finished sketch with a tagline box, and lets it be taken off', async () => {
    const user = userEvent.setup({ delay: null });
    function Host() {
      const [files, setFiles] = useState<File[]>([]);
      return <SketchField files={files} onChange={setFiles} />;
    }
    render(<Host />);
    expect(screen.getAllByRole('button')).toHaveLength(2);
    await user.click(screen.getByRole('button', { name: /Sketch or mark up a photo/ }));
    draw(board());
    await user.click(screen.getByRole('button', { name: 'Use this sketch' }));
    expect(await screen.findByLabelText('Tagline for sketch-1.png')).toHaveValue('Sketch');
    await user.click(screen.getByRole('button', { name: 'Remove sketch-1.png' }));
    expect(screen.queryByLabelText('Tagline for sketch-1.png')).not.toBeInTheDocument();
  });

  it('opens the board with the chosen photo already on it, ready to draw over', async () => {
    const user = userEvent.setup({ delay: null });
    function Host() {
      const [files, setFiles] = useState<File[]>([]);
      return <SketchField files={files} onChange={setFiles} />;
    }
    render(<Host />);
    await user.upload(screen.getByLabelText('Choose a photo to sketch on'), new File(['jpg'], 'wall.jpg', { type: 'image/jpeg' }));
    expect(await screen.findByRole('dialog', { name: 'Sketch' })).toBeInTheDocument();
    // The photo is chosen on the board (the move tool is in hand), with no need to press Add.
    await waitFor(() => expect(screen.getByRole('button', { name: 'Move sheets' })).toHaveAttribute('aria-pressed', 'true'));
    expect(screen.queryByRole('group', { name: 'Add to the board' })).toBeNull();
  });

  it('stops at the most sketches one record takes', () => {
    const files = Array.from({ length: 6 }, (_, index) => new File(['x'], `sketch-${index + 1}.png`, { type: 'image/png' }));
    render(<SketchField files={files} onChange={vi.fn()} />);
    expect(screen.getByRole('button', { name: /Sketch or mark up a photo/ })).toBeDisabled();
  });
});

describe('the sketch board on a phone held sideways', () => {
  const heightOf = (height: number) => Object.defineProperty(window, 'innerHeight', { configurable: true, value: height });

  it('starts with the tools folded away, so the drawing has the room, and opens them from one button', async () => {
    heightOf(390);
    const user = userEvent.setup({ delay: null });
    render(<SketchPad position={1} onDone={vi.fn()} onCancel={vi.fn()} />);
    expect(screen.queryByRole('button', { name: 'Eraser' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Tools' })).toHaveAttribute('aria-expanded', 'false');
    await user.click(screen.getByRole('button', { name: 'Tools' }));
    expect(screen.getByRole('button', { name: 'Eraser' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Tools' }));
    expect(screen.queryByRole('button', { name: 'Eraser' })).toBeNull();
    heightOf(768);
  });

  it('starts with the tools open on a tall screen, and they can be folded away there too', async () => {
    heightOf(768);
    const user = userEvent.setup({ delay: null });
    render(<SketchPad position={1} onDone={vi.fn()} onCancel={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'Eraser' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Tools' }));
    expect(screen.queryByRole('button', { name: 'Eraser' })).toBeNull();
  });

  it('keeps clear of the notch and the home bar, and puts the bar on one row on a short screen', () => {
    render(<SketchPad position={1} onDone={vi.fn()} onCancel={vi.fn()} />);
    const root = screen.getByRole('dialog', { name: 'Sketch' });
    expect(root.className).toMatch(/pt-\[env\(safe-area-inset-top\)\]/);
    expect(root.className).toMatch(/pb-\[env\(safe-area-inset-bottom\)\]/);
    expect(root.className).toMatch(/pl-\[env\(safe-area-inset-left\)\]/);
    // The bar wraps rather than scrolls, so every button is on screen, and the title shows only on wide screens so the drawing keeps the height.
    expect(screen.getByRole('heading', { name: 'Sketch board', hidden: true }).className).toMatch(/hidden/);
    expect(screen.getByRole('button', { name: 'Cancel' }).parentElement?.parentElement?.className).toMatch(/flex-wrap/);
    expect(screen.getByRole('button', { name: 'Cancel' }).parentElement?.parentElement?.className).not.toMatch(/overflow-x-auto/);
  });
});
