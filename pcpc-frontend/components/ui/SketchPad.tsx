'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import { prepareImage } from '@/lib/image';
import {
  blankSheet,
  fitWithin,
  isDrawingPointer,
  segmentWidth,
  SKETCH_COLOURS,
  SKETCH_SIZES,
  sketchFileName,
  toPadPoint,
  type SketchColourKey,
  type SketchPoint,
  type SketchSizeKey,
  type SketchStroke,
  type SketchTool,
} from '@/lib/sketch';

interface Props {
  /** A photo to draw over. Without one, the sketch starts on a blank white sheet. */
  background?: File | null;
  /** Which sketch of the record this is, for the file's name. */
  position: number;
  onDone: (file: File) => void;
  onCancel: () => void;
}

/** One line from a point to the next, in the pad's own pixels. An eraser rubs out the drawing only: the photo underneath stays. */
function drawSegment(ctx: CanvasRenderingContext2D, stroke: SketchStroke, from: SketchPoint, to: SketchPoint) {
  ctx.globalCompositeOperation = stroke.tool === 'eraser' ? 'destination-out' : 'source-over';
  ctx.strokeStyle = stroke.colour;
  ctx.fillStyle = stroke.colour;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const width = segmentWidth(stroke, stroke.pointerType, to.pressure);
  ctx.lineWidth = width;
  if (from === to) {
    ctx.beginPath();
    ctx.arc(to.x, to.y, width / 2, 0, Math.PI * 2);
    ctx.fill();
    return;
  }
  ctx.beginPath();
  ctx.moveTo(from.x, from.y);
  ctx.lineTo(to.x, to.y);
  ctx.stroke();
}

function replay(ctx: CanvasRenderingContext2D, width: number, height: number, strokes: SketchStroke[]) {
  ctx.globalCompositeOperation = 'source-over';
  ctx.clearRect(0, 0, width, height);
  for (const stroke of strokes) {
    const first = stroke.points[0];
    if (!first) continue;
    drawSegment(ctx, stroke, first, first);
    for (let index = 1; index < stroke.points.length; index += 1) drawSegment(ctx, stroke, stroke.points[index - 1]!, stroke.points[index]!);
  }
}

const toggle = (active: boolean) => `pcpc-btn min-h-11 text-xs ${active ? 'pcpc-btn-primary font-bold' : 'pcpc-btn-secondary'}`;

/**
 * A full-screen sketch pad. A finger, an S Pen, an Apple Pencil and a mouse all draw the same way (pointer events); a pen's pressure changes
 * its line, and once a pen is in use the palm resting on the screen is ignored. The sketch is saved as a PNG file, so it travels like any
 * photo: the same upload, the same visibility, the same PDF. A photo underneath is kept as it was; only the drawing is rubbed out by the eraser.
 */
export function SketchPad({ background, position, onDone, onCancel }: Props) {
  const rootRef = useRef<HTMLDivElement>(null);
  const photoCanvas = useRef<HTMLCanvasElement>(null);
  const drawCanvas = useRef<HTMLCanvasElement>(null);
  const bitmap = useRef<ImageBitmap | null>(null);
  const strokes = useRef<SketchStroke[]>([]);
  const cleared = useRef<SketchStroke[] | null>(null);
  const active = useRef<{ id: number; stroke: SketchStroke } | null>(null);

  const [size, setSize] = useState<{ width: number; height: number } | null>(() => (background ? null : blankSheet(window.innerWidth, window.innerHeight)));
  const [count, setCount] = useState(0);
  const [tool, setTool] = useState<SketchTool>('pen');
  const [colour, setColour] = useState<SketchColourKey>('black');
  const [thickness, setThickness] = useState<SketchSizeKey>('thin');
  const [penOnly, setPenOnly] = useState(false);
  const [canRestore, setCanRestore] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  // The listeners read the current choices from here, so they are attached once and not on every tap of a button.
  const choice = useRef({ tool, colour, thickness, penOnly });
  useEffect(() => { choice.current = { tool, colour, thickness, penOnly }; });
  const fingerAllowed = useRef(false);
  const penSeen = useRef(false);

  // A photo to draw over is read, turned upright and scaled down; the pad then takes its size.
  useEffect(() => {
    if (!background) return;
    let cancelled = false;
    (async () => {
      try {
        const prepared = await prepareImage(background);
        const image = await createImageBitmap(prepared, { imageOrientation: 'from-image' });
        if (cancelled) return;
        bitmap.current = image;
        setSize(fitWithin(image.width, image.height));
      } catch {
        if (!cancelled) setProblem('This photo cannot be opened for sketching. Cancel, and take or choose another, or sketch on a blank sheet.');
      }
    })();
    return () => { cancelled = true; };
  }, [background]);

  // The white sheet, or the photo, under the drawing.
  useEffect(() => {
    const canvas = photoCanvas.current;
    const ctx = size ? canvas?.getContext('2d') : null;
    if (!canvas || !ctx || !size) return;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, size.width, size.height);
    if (bitmap.current) ctx.drawImage(bitmap.current, 0, 0, size.width, size.height);
  }, [size]);

  const finish = useCallback(() => {
    const current = active.current;
    active.current = null;
    if (!current) return;
    strokes.current.push(current.stroke);
    cleared.current = null;
    setCanRestore(false);
    setCount(strokes.current.length);
  }, []);

  useEffect(() => {
    const canvas = drawCanvas.current;
    if (!canvas || !size) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const pointOf = (event: PointerEvent): SketchPoint => {
      const box = canvas.getBoundingClientRect();
      const at = toPadPoint({ x: event.clientX, y: event.clientY }, box, size);
      return event.pointerType === 'pen' && event.pressure > 0 ? { ...at, pressure: event.pressure } : at;
    };
    const down = (event: PointerEvent) => {
      if (active.current || !isDrawingPointer(event)) return;
      if (event.pointerType === 'pen') penSeen.current = true;
      // With a pen in hand, a palm or a finger on the glass is not drawing.
      if (event.pointerType === 'touch' && penSeen.current && !fingerAllowed.current) { setPenOnly(true); return; }
      event.preventDefault();
      canvas.setPointerCapture?.(event.pointerId);
      const { tool: chosen, colour: colourKey, thickness: thicknessKey } = choice.current;
      const stroke: SketchStroke = {
        tool: chosen,
        colour: SKETCH_COLOURS.find((entry) => entry.key === colourKey)!.value,
        width: SKETCH_SIZES.find((entry) => entry.key === thicknessKey)!.width,
        ...(event.pointerType ? { pointerType: event.pointerType } : {}),
        points: [],
      };
      const start = pointOf(event);
      stroke.points.push(start);
      active.current = { id: event.pointerId, stroke };
      drawSegment(ctx, stroke, start, start);
    };
    const move = (event: PointerEvent) => {
      const current = active.current;
      if (!current || current.id !== event.pointerId) return;
      event.preventDefault();
      const next = pointOf(event);
      const previous = current.stroke.points[current.stroke.points.length - 1]!;
      current.stroke.points.push(next);
      drawSegment(ctx, current.stroke, previous, next);
    };
    const up = (event: PointerEvent) => {
      if (active.current && active.current.id === event.pointerId) finish();
    };
    canvas.addEventListener('pointerdown', down);
    canvas.addEventListener('pointermove', move);
    canvas.addEventListener('pointerup', up);
    canvas.addEventListener('pointercancel', up);
    return () => {
      canvas.removeEventListener('pointerdown', down);
      canvas.removeEventListener('pointermove', move);
      canvas.removeEventListener('pointerup', up);
      canvas.removeEventListener('pointercancel', up);
    };
  }, [size, finish]);

  const cancel = useCallback(() => {
    if (strokes.current.length > 0) setConfirmDiscard(true);
    else onCancel();
  }, [onCancel]);

  // The pad sits above the form that opened it. Escape and Tab belong to the pad, not to the form underneath.
  useEffect(() => {
    rootRef.current?.focus();
    const keys = (event: KeyboardEvent) => {
      const root = rootRef.current;
      if (!root) return;
      if (event.key === 'Escape') {
        event.stopImmediatePropagation();
        event.preventDefault();
        cancel();
      } else if (event.key === 'Tab') {
        event.stopImmediatePropagation();
        const items = Array.from(root.querySelectorAll<HTMLElement>('button:not([disabled])'));
        if (items.length === 0) return;
        const first = items[0]!;
        const last = items[items.length - 1]!;
        if (event.shiftKey && (document.activeElement === first || document.activeElement === root)) { event.preventDefault(); last.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
      }
    };
    window.addEventListener('keydown', keys, true);
    return () => window.removeEventListener('keydown', keys, true);
  }, [cancel]);

  function redraw() {
    const canvas = drawCanvas.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx || !size) return;
    replay(ctx, size.width, size.height, strokes.current);
    setCount(strokes.current.length);
  }

  function undo() {
    if (strokes.current.length > 0) strokes.current.pop();
    else if (cleared.current) { strokes.current = cleared.current; cleared.current = null; setCanRestore(false); }
    redraw();
  }

  function clearAll() {
    if (strokes.current.length === 0) return;
    cleared.current = strokes.current;
    setCanRestore(true);
    strokes.current = [];
    redraw();
  }

  function done() {
    const base = photoCanvas.current;
    const top = drawCanvas.current;
    if (!base || !top || !size || strokes.current.length === 0) return;
    const out = document.createElement('canvas');
    out.width = size.width;
    out.height = size.height;
    const ctx = out.getContext('2d');
    if (!ctx) return setProblem('This device could not save the sketch.');
    ctx.drawImage(base, 0, 0);
    ctx.drawImage(top, 0, 0);
    out.toBlob((blob) => {
      if (!blob) return setProblem('This device could not save the sketch.');
      onDone(new File([blob], sketchFileName(position), { type: 'image/png' }));
    }, 'image/png');
  }

  const ratio = size ? size.width / size.height : 1.6;
  return createPortal(
    <div ref={rootRef} tabIndex={-1} role="dialog" aria-modal="true" aria-label="Sketch" className="fixed inset-0 z-[70] flex flex-col bg-background outline-none">
      <div className="flex items-center justify-between gap-2 border-b border-border p-2">
        <h2 className="px-2 text-sm font-bold">{background ? 'Sketch on the photo' : 'Sketch'}</h2>
        <button type="button" className="pcpc-btn pcpc-btn-secondary min-h-11 text-xs" onClick={cancel}>Cancel</button>
      </div>

      {confirmDiscard && (
        <div role="alertdialog" aria-label="Discard this sketch?" className="flex flex-wrap items-center gap-2 border-b border-border bg-sunken p-2 text-xs">
          <span className="font-bold">Discard this sketch? What you drew will be lost.</span>
          <button type="button" className="pcpc-btn pcpc-btn-secondary min-h-11 text-xs" onClick={() => setConfirmDiscard(false)}>Keep drawing</button>
          <button type="button" className="pcpc-btn pcpc-btn-primary min-h-11 text-xs" onClick={onCancel}>Discard</button>
        </div>
      )}

      <div className="flex min-h-0 flex-1 items-center justify-center overflow-hidden bg-sunken p-2">
        {problem ? (
          <p role="alert" className="max-w-sm text-center text-sm text-danger">{problem}</p>
        ) : !size ? (
          <p role="status" className="text-sm text-muted-foreground">Opening the photo...</p>
        ) : (
          <div className="relative shadow-md" style={{ aspectRatio: `${ratio}`, width: `min(100%, calc((100dvh - 15rem) * ${ratio}))` }}>
            <canvas ref={photoCanvas} width={size.width} height={size.height} aria-hidden="true" className="absolute inset-0 h-full w-full" />
            <canvas
              ref={drawCanvas}
              width={size.width}
              height={size.height}
              role="img"
              aria-label="Drawing area. Draw with a finger, a pen or a mouse."
              data-testid="sketch-canvas"
              className="absolute inset-0 h-full w-full cursor-crosshair"
              style={{ touchAction: 'none' }}
            />
          </div>
        )}
      </div>

      {penOnly && (
        <p role="status" className="flex flex-wrap items-center gap-2 border-t border-border bg-sunken px-3 py-1.5 text-xs">
          A pen is in use, so touches from your hand are ignored.
          <button type="button" className="pcpc-btn pcpc-btn-secondary min-h-11 text-xs" onClick={() => { fingerAllowed.current = true; setPenOnly(false); }}>Draw with my finger too</button>
        </p>
      )}

      <div className="space-y-2 border-t border-border bg-card p-2">
        <div className="flex flex-wrap gap-2" role="group" aria-label="Tool">
          <button type="button" aria-pressed={tool === 'pen'} className={toggle(tool === 'pen')} onClick={() => setTool('pen')}>Pen</button>
          <button type="button" aria-pressed={tool === 'eraser'} className={toggle(tool === 'eraser')} onClick={() => setTool('eraser')}>Eraser</button>
          <span className="mx-1 w-px self-stretch bg-border" aria-hidden="true" />
          {SKETCH_COLOURS.map((entry) => (
            <button key={entry.key} type="button" aria-pressed={colour === entry.key} className={`${toggle(colour === entry.key)} gap-1.5`} onClick={() => { setColour(entry.key); setTool('pen'); }}>
              <span aria-hidden="true" className="inline-block size-3.5 rounded-full border border-white/70" style={{ background: entry.value }} />
              {entry.label}
            </button>
          ))}
          <span className="mx-1 w-px self-stretch bg-border" aria-hidden="true" />
          {SKETCH_SIZES.map((entry) => (
            <button key={entry.key} type="button" aria-pressed={thickness === entry.key} className={toggle(thickness === entry.key)} onClick={() => setThickness(entry.key)}>{entry.label}</button>
          ))}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex gap-2">
            <button type="button" className="pcpc-btn pcpc-btn-secondary min-h-11 text-xs disabled:opacity-50" disabled={count === 0 && !canRestore} onClick={undo}>Undo</button>
            <button type="button" className="pcpc-btn pcpc-btn-secondary min-h-11 text-xs disabled:opacity-50" disabled={count === 0} onClick={clearAll}>Clear</button>
          </div>
          <button type="button" className="pcpc-btn pcpc-btn-primary min-h-11 text-xs disabled:opacity-50" disabled={count === 0} onClick={done}>Use this sketch</button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
