'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import { PdfPagePicker } from '@/components/ui/PdfPagePicker';
import { SketchTools, chip, toggle, type ToolChoice } from '@/components/ui/SketchTools';
import { photoProblem, prepareImage } from '@/lib/image';
import { isPdf, openPdf, PdfProblem, type PdfDocument } from '@/lib/pdf-pages';
import {
  BOARD,
  BRUSH_SIZE,
  DEFAULT_COLOUR,
  ERASER_SIZES,
  HOME_RECT,
  blankSheet,
  boundsOf,
  brushOf,
  cropItem,
  cropSidesAt,
  dragCropSides,
  exportPlan,
  fitView,
  fitWithin,
  isDrawingPointer,
  isLocked,
  itemAt,
  moveItem,
  placeNext,
  resizeItem,
  sketchFileName,
  sourceOf,
  strokeBounds,
  toBoardPoint,
  zoomAt,
  type BoardItem,
  type CropSide,
  type ItemKind,
  type Point,
  type Rect,
  type SketchStroke,
  type View,
} from '@/lib/sketch';
import { commitLive, drawSegment, makeRng, replayStroke, usesLiveLayer } from '@/lib/sketch-draw';

interface Props {
  position: number;
  /** A photo to start from: it is put on the board at once, ready to draw over. */
  initialPhoto?: File;
  onDone: (file: File) => void;
  onCancel: () => void;
}

type Gesture =
  | { kind: 'none' }
  | { kind: 'draw'; id: number; stroke: SketchStroke; rng: () => number; live: boolean }
  | { kind: 'pan'; id: number; last: Point }
  | { kind: 'pinch'; startDist: number; startMid: Point; startView: View }
  | { kind: 'move'; id: number; item: number; last: Point }
  | { kind: 'resize'; id: number; item: number }
  | { kind: 'crop'; id: number; sides: CropSide[] };

const HANDLE = 28;
/** A PDF page is read at this many pixels on its longest side, so a drawing stays sharp when zoomed in. */
const PDF_PAGE_SIDE = 2400;
const recentColours: string[] = [];

function context(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
  return canvas.getContext('2d') as CanvasRenderingContext2D;
}

/**
 * A full-screen sketch board. Sheets and photos are put on it and drawn over, and so is the empty board around them. A finger, an S Pen, an
 * Apple Pencil and a mouse all draw the same way (pointer events); with a pen in hand, fingers look around instead (one drags, two zoom).
 * The board is saved as one PNG, cropped to what is on it, so it travels like any photo: the same upload, the same visibility, the same PDF.
 */
export function SketchPad({ position, initialPhoto, onDone, onCancel }: Props) {
  const rootRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const photoInput = useRef<HTMLInputElement>(null);
  const pdfInput = useRef<HTMLInputElement>(null);
  const cropFrame = useRef<{ item: number; frame: Rect } | null>(null);
  const openDoc = useRef<PdfDocument | null>(null);
  const ink = useRef<HTMLCanvasElement | null>(null);
  const liveLayer = useRef<HTMLCanvasElement | null>(null);
  const bitmaps = useRef(new Map<number, ImageBitmap>());
  const items = useRef<BoardItem[]>([]);
  const strokes = useRef<SketchStroke[]>([]);
  const redo = useRef<SketchStroke[]>([]);
  const cleared = useRef<SketchStroke[] | null>(null);
  const selectedId = useRef<number | null>(null);
  const nextId = useRef(1);
  const view = useRef<View>({ scale: 0.5, x: 0, y: 0 });
  const viewport = useRef({ width: 800, height: 500, ratio: 1 });
  const gesture = useRef<Gesture>({ kind: 'none' });
  const pointers = useRef(new Map<number, Point & { type: string }>());
  const frame = useRef<number | null>(null);
  const penSeen = useRef(false);
  const fingerAllowed = useRef(false);

  const [choice, setChoice] = useState<ToolChoice>({ tool: 'brush', brush: 'pen', colour: DEFAULT_COLOUR, size: BRUSH_SIZE.start, eraser: 'medium' });
  const [counts, setCounts] = useState({ strokes: 0, redo: 0, items: 0 });
  const [selected, setSelected] = useState<{ kind: ItemKind; locked: boolean } | null>(null);
  const [cropping, setCropping] = useState(false);
  const [pdf, setPdf] = useState<{ document: PdfDocument; name: string } | null>(null);
  const [canRestore, setCanRestore] = useState(false);
  const [adding, setAdding] = useState(false);
  // On a phone held sideways there is little height, so the tools start folded away and the drawing gets the room.
  const [toolsOpen, setToolsOpen] = useState(() => typeof window === 'undefined' || window.innerHeight >= 400);
  const [busy, setBusy] = useState(false);
  const [penOnly, setPenOnly] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [recent, setRecent] = useState<string[]>(recentColours);

  // The pointer listeners read the current choices from here, so they are attached once and not on every tap of a button.
  const picked = useRef(choice);
  useEffect(() => { picked.current = choice; });

  const sync = useCallback(() => {
    setCounts({ strokes: strokes.current.length, redo: redo.current.length, items: items.current.length });
    const item = items.current.find((entry) => entry.id === selectedId.current);
    setSelected(item ? { kind: item.kind, locked: isLocked(item, strokes.current.length) } : null);
    setCanRestore(cleared.current !== null);
  }, []);

  const render = useCallback(() => {
    frame.current = null;
    const canvas = canvasRef.current;
    const picture = ink.current;
    if (!canvas || !picture) return;
    const ctx = context(canvas);
    const { width, height, ratio } = viewport.current;
    const v = view.current;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.fillStyle = '#d1d5db';
    ctx.fillRect(0, 0, width, height);
    ctx.save();
    ctx.translate(v.x, v.y);
    ctx.scale(v.scale, v.scale);
    ctx.fillStyle = '#f9fafb';
    ctx.fillRect(0, 0, BOARD.width, BOARD.height);
    ctx.imageSmoothingQuality = 'high';
    for (const item of items.current) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(item.x, item.y, item.width, item.height);
      const bitmap = bitmaps.current.get(item.id);
      if (bitmap) {
        const part = sourceOf(item.crop, bitmap);
        ctx.drawImage(bitmap, part.x, part.y, part.width, part.height, item.x, item.y, item.width, item.height);
      }
    }
    ctx.drawImage(picture, 0, 0);
    const active = gesture.current;
    if (active.kind === 'draw' && active.live && liveLayer.current) {
      ctx.globalAlpha = brushOf(active.stroke.brush).alpha;
      ctx.drawImage(liveLayer.current, 0, 0);
      ctx.globalAlpha = 1;
    }
    ctx.restore();
    const framing = cropFrame.current;
    const chosen = items.current.find((entry) => entry.id === selectedId.current);
    if (framing && chosen) {
      // Cropping: what will be cut away is dimmed, and the frame to drag is drawn over the picture.
      const sx = (value: number) => value * v.scale + v.x;
      const sy = (value: number) => value * v.scale + v.y;
      const f = framing.frame;
      ctx.fillStyle = 'rgba(0,0,0,0.5)';
      ctx.fillRect(sx(chosen.x), sy(chosen.y), chosen.width * v.scale, (f.y - chosen.y) * v.scale);
      ctx.fillRect(sx(chosen.x), sy(f.y + f.height), chosen.width * v.scale, (chosen.y + chosen.height - f.y - f.height) * v.scale);
      ctx.fillRect(sx(chosen.x), sy(f.y), (f.x - chosen.x) * v.scale, f.height * v.scale);
      ctx.fillRect(sx(f.x + f.width), sy(f.y), (chosen.x + chosen.width - f.x - f.width) * v.scale, f.height * v.scale);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.strokeRect(sx(f.x), sy(f.y), f.width * v.scale, f.height * v.scale);
      ctx.fillStyle = '#1d4ed8';
      for (const [hx, hy] of [[f.x, f.y], [f.x + f.width, f.y], [f.x, f.y + f.height], [f.x + f.width, f.y + f.height], [f.x + f.width / 2, f.y], [f.x + f.width / 2, f.y + f.height], [f.x, f.y + f.height / 2], [f.x + f.width, f.y + f.height / 2]] as const) {
        ctx.fillRect(sx(hx) - 8, sy(hy) - 8, 16, 16);
      }
    } else if (chosen) {
      const left = chosen.x * v.scale + v.x;
      const top = chosen.y * v.scale + v.y;
      ctx.strokeStyle = '#1d4ed8';
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 4]);
      ctx.strokeRect(left, top, chosen.width * v.scale, chosen.height * v.scale);
      ctx.setLineDash([]);
      if (!isLocked(chosen, strokes.current.length)) {
        ctx.fillStyle = '#1d4ed8';
        ctx.fillRect(left + chosen.width * v.scale - HANDLE / 2, top + chosen.height * v.scale - HANDLE / 2, HANDLE, HANDLE);
      }
    }
  }, []);

  const schedule = useCallback(() => {
    if (frame.current !== null) return;
    frame.current = typeof window.requestAnimationFrame === 'function' ? window.requestAnimationFrame(() => render()) : window.setTimeout(render, 16);
  }, [render]);

  const getLive = useCallback((): CanvasRenderingContext2D => {
    if (!liveLayer.current) {
      const layer = document.createElement('canvas');
      layer.width = BOARD.width;
      layer.height = BOARD.height;
      liveLayer.current = layer;
    }
    return context(liveLayer.current);
  }, []);

  const redraw = useCallback(() => {
    const picture = ink.current;
    if (!picture) return;
    const ctx = context(picture);
    ctx.globalCompositeOperation = 'source-over';
    ctx.clearRect(0, 0, BOARD.width, BOARD.height);
    if (liveLayer.current) context(liveLayer.current).clearRect(0, 0, BOARD.width, BOARD.height);
    for (const stroke of strokes.current) replayStroke(ctx, getLive, BOARD, stroke);
    schedule();
  }, [getLive, schedule]);

  // The drawing surface and the size of the screen it is shown on.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const picture = document.createElement('canvas');
    picture.width = BOARD.width;
    picture.height = BOARD.height;
    ink.current = picture;
    let started = false;
    const measure = () => {
      const box = canvas.getBoundingClientRect();
      const ratio = Math.min(2, window.devicePixelRatio || 1);
      viewport.current = { width: box.width || 800, height: box.height || 500, ratio };
      canvas.width = Math.round(viewport.current.width * ratio);
      canvas.height = Math.round(viewport.current.height * ratio);
      if (!started) {
        started = true;
        view.current = fitView(HOME_RECT, viewport.current);
      }
      schedule();
    };
    measure();
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(measure) : null;
    observer?.observe(canvas);
    window.addEventListener('resize', measure);
    const maps = bitmaps.current;
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', measure);
      for (const bitmap of maps.values()) bitmap.close?.();
      maps.clear();
      if (frame.current !== null) window.cancelAnimationFrame?.(frame.current);
    };
  }, [schedule]);

  const finishStroke = useCallback(() => {
    const active = gesture.current;
    if (active.kind !== 'draw') return;
    gesture.current = { kind: 'none' };
    if (active.live && ink.current && liveLayer.current) commitLive(context(ink.current), context(liveLayer.current), BOARD, active.stroke);
    strokes.current.push(active.stroke);
    redo.current = [];
    cleared.current = null;
    if (active.stroke.tool === 'brush' && !/^#(111827|6b7280|ffffff|c1121f|ea580c|facc15|15803d|0f766e|1d4ed8|7e22ce|db2777|78350f)$/i.test(active.stroke.colour)) {
      recentColours.splice(0, recentColours.length, ...[active.stroke.colour, ...recentColours.filter((value) => value !== active.stroke.colour)].slice(0, 5));
      setRecent([...recentColours]);
    }
    setNotice(null);
    sync();
    schedule();
  }, [schedule, sync]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const at = (event: PointerEvent): Point => {
      const box = canvas.getBoundingClientRect();
      return { x: event.clientX - box.left, y: event.clientY - box.top };
    };
    const pair = () => {
      const [a, b] = [...pointers.current.values()];
      return a && b ? { dist: Math.hypot(a.x - b.x, a.y - b.y) || 1, mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } } : null;
    };
    const startStroke = (event: PointerEvent, p: Point) => {
      const c = picked.current;
      const board = toBoardPoint(p, view.current);
      const point = event.pointerType === 'pen' && event.pressure > 0 ? { ...board, pressure: event.pressure } : board;
      const eraser = c.tool === 'eraser';
      const stroke: SketchStroke = {
        tool: eraser ? 'eraser' : 'brush',
        brush: c.brush,
        colour: c.colour,
        size: eraser ? ERASER_SIZES.find((entry) => entry.key === c.eraser)!.size : c.size,
        ...(event.pointerType ? { pointerType: event.pointerType } : {}),
        seed: Math.floor(Math.random() * 2 ** 31),
        points: [point],
      };
      const rng = makeRng(stroke.seed);
      const live = usesLiveLayer(stroke);
      drawSegment(live ? getLive() : context(ink.current!), stroke, point, point, rng);
      gesture.current = { kind: 'draw', id: event.pointerId, stroke, rng, live };
      schedule();
    };
    const down = (event: PointerEvent) => {
      const p = at(event);
      pointers.current.set(event.pointerId, { ...p, type: event.pointerType });
      canvas.setPointerCapture?.(event.pointerId);
      if (event.pointerType === 'pen') penSeen.current = true;
      event.preventDefault();
      setAdding(false);
      const second = pointers.current.size >= 2 && event.pointerType !== 'mouse';
      if (second) {
        // A second finger is a pinch, not a line: a stroke that had just begun is taken back.
        if (gesture.current.kind === 'draw') {
          gesture.current = { kind: 'none' };
          redraw();
        }
        const both = pair();
        if (both) gesture.current = { kind: 'pinch', startDist: both.dist, startMid: both.mid, startView: { ...view.current } };
        return;
      }
      if (gesture.current.kind !== 'none') return;
      const c = picked.current;
      const palm = event.pointerType === 'touch' && penSeen.current && !fingerAllowed.current;
      if (palm) setPenOnly(true);
      if (c.tool === 'hand' || palm || (event.pointerType === 'mouse' && event.button === 1)) {
        gesture.current = { kind: 'pan', id: event.pointerId, last: p };
        return;
      }
      if (c.tool === 'brush' || c.tool === 'eraser') {
        if (isDrawingPointer(event)) startStroke(event, p);
        return;
      }
      const board = toBoardPoint(p, view.current);
      if (cropFrame.current) {
        // Cropping: an edge or corner of the frame is dragged; anywhere else looks around.
        const sides = cropSidesAt(cropFrame.current.frame, board, HANDLE / view.current.scale);
        gesture.current = sides.length > 0 ? { kind: 'crop', id: event.pointerId, sides } : { kind: 'pan', id: event.pointerId, last: p };
        return;
      }
      // The move tool: a corner handle resizes, a sheet or photo moves, empty board looks around.
      const chosen = items.current.find((entry) => entry.id === selectedId.current);
      if (chosen && !isLocked(chosen, strokes.current.length)) {
        const cornerX = (chosen.x + chosen.width) * view.current.scale + view.current.x;
        const cornerY = (chosen.y + chosen.height) * view.current.scale + view.current.y;
        if (Math.hypot(p.x - cornerX, p.y - cornerY) <= HANDLE) {
          gesture.current = { kind: 'resize', id: event.pointerId, item: chosen.id };
          return;
        }
      }
      const hit = itemAt(items.current, board);
      selectedId.current = hit?.id ?? null;
      if (hit && !isLocked(hit, strokes.current.length)) gesture.current = { kind: 'move', id: event.pointerId, item: hit.id, last: board };
      else {
        if (hit) setNotice('That sheet is fixed because you have drawn since adding it. Undo the drawing to move it.');
        gesture.current = { kind: 'pan', id: event.pointerId, last: p };
      }
      sync();
      schedule();
    };
    const move = (event: PointerEvent) => {
      if (!pointers.current.has(event.pointerId)) return;
      const p = at(event);
      pointers.current.set(event.pointerId, { ...p, type: event.pointerType });
      const g = gesture.current;
      if (g.kind === 'pinch') {
        const both = pair();
        if (!both) return;
        const zoomed = zoomAt(g.startView, both.dist / g.startDist, g.startMid);
        view.current = { ...zoomed, x: zoomed.x + both.mid.x - g.startMid.x, y: zoomed.y + both.mid.y - g.startMid.y };
        schedule();
        return;
      }
      if (!('id' in g) || g.id !== event.pointerId) return;
      event.preventDefault();
      if (g.kind === 'draw') {
        const board = toBoardPoint(p, view.current);
        const next = event.pointerType === 'pen' && event.pressure > 0 ? { ...board, pressure: event.pressure } : board;
        const previous = g.stroke.points[g.stroke.points.length - 1]!;
        g.stroke.points.push(next);
        drawSegment(g.live ? getLive() : context(ink.current!), g.stroke, previous, next, g.rng);
      } else if (g.kind === 'pan') {
        view.current = { ...view.current, x: view.current.x + p.x - g.last.x, y: view.current.y + p.y - g.last.y };
        g.last = p;
      } else if (g.kind === 'move') {
        const board = toBoardPoint(p, view.current);
        items.current = items.current.map((item) => (item.id === g.item ? { ...item, ...moveItem(item, board.x - g.last.x, board.y - g.last.y) } : item));
        g.last = board;
      } else if (g.kind === 'crop') {
        const framing = cropFrame.current;
        const holder = framing && items.current.find((entry) => entry.id === framing.item);
        if (framing && holder) framing.frame = dragCropSides(framing.frame, holder, g.sides, toBoardPoint(p, view.current));
      } else if (g.kind === 'resize') {
        const board = toBoardPoint(p, view.current);
        items.current = items.current.map((item) => (item.id === g.item ? { ...item, ...resizeItem(item, board) } : item));
      }
      schedule();
    };
    const up = (event: PointerEvent) => {
      pointers.current.delete(event.pointerId);
      const g = gesture.current;
      if (g.kind === 'pinch') {
        if (pointers.current.size < 2) gesture.current = { kind: 'none' };
        return;
      }
      if ('id' in g && g.id === event.pointerId) {
        if (g.kind === 'draw') finishStroke();
        else gesture.current = { kind: 'none' };
      }
    };
    const wheel = (event: WheelEvent) => {
      event.preventDefault();
      const box = canvas.getBoundingClientRect();
      view.current = zoomAt(view.current, Math.exp(-event.deltaY * 0.0015), { x: event.clientX - box.left, y: event.clientY - box.top });
      schedule();
    };
    canvas.addEventListener('pointerdown', down);
    canvas.addEventListener('pointermove', move);
    canvas.addEventListener('pointerup', up);
    canvas.addEventListener('pointercancel', up);
    canvas.addEventListener('wheel', wheel, { passive: false });
    return () => {
      canvas.removeEventListener('pointerdown', down);
      canvas.removeEventListener('pointermove', move);
      canvas.removeEventListener('pointerup', up);
      canvas.removeEventListener('pointercancel', up);
      canvas.removeEventListener('wheel', wheel);
    };
  }, [finishStroke, getLive, redraw, schedule, sync]);

  // A PDF still open when the board closes is let go of.
  useEffect(() => () => openDoc.current?.close(), []);

  const cancel = useCallback(() => {
    if (strokes.current.length > 0 || items.current.length > 0) setConfirmDiscard(true);
    else onCancel();
  }, [onCancel]);

  // The board sits above the form that opened it. Escape and Tab belong to the board, not to the form underneath.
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
        const found = Array.from(root.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled]):not([type="file"])'));
        if (found.length === 0) return;
        const first = found[0]!;
        const last = found[found.length - 1]!;
        if (event.shiftKey && (document.activeElement === first || document.activeElement === root)) { event.preventDefault(); last.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
      }
    };
    window.addEventListener('keydown', keys, true);
    return () => window.removeEventListener('keydown', keys, true);
  }, [cancel]);

  // Marking up a photo: it goes on the board as soon as the board is ready (once, even if the page re-renders).
  const started = useRef(false);
  useEffect(() => {
    if (!initialPhoto || started.current) return;
    started.current = true;
    void addPhoto(initialPhoto);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialPhoto]);

  /* ------------------------------ what the buttons do ------------------------------ */

  const show = (rect: { x: number; y: number; width: number; height: number }) => {
    view.current = fitView(rect, viewport.current);
    schedule();
  };

  const place = (kind: ItemKind, natural: { width: number; height: number }, bitmap?: ImageBitmap) => {
    const rect = placeNext(items.current, natural);
    const id = nextId.current++;
    items.current = [...items.current, { id, kind, ...rect, addedAt: strokes.current.length }];
    if (bitmap) bitmaps.current.set(id, bitmap);
    selectedId.current = id;
    stopCropping();
    setChoice((current) => ({ ...current, tool: 'select' }));
    setNotice(null);
    setAdding(false);
    show(rect);
    sync();
  };

  async function addPhoto(file: File | undefined) {
    if (!file) return;
    const issue = photoProblem(file);
    if (issue) return setProblem(issue);
    setProblem(null);
    setBusy(true);
    try {
      const prepared = await prepareImage(file);
      const bitmap = await createImageBitmap(prepared, { imageOrientation: 'from-image' });
      place('photo', fitWithin(bitmap.width, bitmap.height), bitmap);
    } catch {
      setProblem('This photo could not be opened. Try another, or add a blank sheet.');
    } finally {
      setBusy(false);
    }
  }

  function stopCropping() {
    cropFrame.current = null;
    setCropping(false);
    schedule();
  }

  function startCrop() {
    const item = items.current.find((entry) => entry.id === selectedId.current);
    if (!item || isLocked(item, strokes.current.length)) return;
    cropFrame.current = { item: item.id, frame: { x: item.x, y: item.y, width: item.width, height: item.height } };
    setCropping(true);
    setNotice(null);
    schedule();
  }

  function applyCrop() {
    const framing = cropFrame.current;
    if (framing) items.current = items.current.map((item) => (item.id === framing.item ? cropItem(item, framing.frame) : item));
    stopCropping();
    sync();
  }

  const chooseTool = (tool: ToolChoice['tool']) => {
    stopCropping();
    setChoice((current) => ({ ...current, tool }));
  };

  async function addPdf(file: File | undefined) {
    if (!file) return;
    if (!isPdf(file)) return setProblem('Choose a PDF file.');
    setProblem(null);
    setBusy(true);
    try {
      const document = await openPdf(file);
      if (document.pages === 1) {
        const picture = await document.render(1, PDF_PAGE_SIDE);
        document.close();
        place('pdf', fitWithin(picture.width, picture.height), picture);
      } else {
        setAdding(false);
        openDoc.current = document;
        setPdf({ document, name: file.name });
      }
    } catch (error) {
      setProblem(error instanceof PdfProblem ? error.message : 'This PDF could not be opened. Try another copy.');
    } finally {
      setBusy(false);
    }
  }

  async function pickPdfPage(page: number) {
    const chosen = pdf;
    if (!chosen) return;
    setBusy(true);
    try {
      const picture = await chosen.document.render(page, PDF_PAGE_SIDE);
      dropPdf();
      place('pdf', fitWithin(picture.width, picture.height), picture);
    } catch {
      setProblem('That page could not be opened. Choose another page.');
    } finally {
      setBusy(false);
    }
  }

  function dropPdf() {
    openDoc.current?.close();
    openDoc.current = null;
    setPdf(null);
  }

  const zoomBy = (factor: number) => {
    view.current = zoomAt(view.current, factor, { x: viewport.current.width / 2, y: viewport.current.height / 2 });
    schedule();
  };

  const fitAll = () => {
    const content = boundsOf([...items.current, ...strokes.current.flatMap((stroke) => strokeBounds(stroke) ?? [])]);
    show(content ?? HOME_RECT);
  };

  function undo() {
    if (strokes.current.length > 0) redo.current.push(strokes.current.pop()!);
    else if (cleared.current) {
      strokes.current = cleared.current;
      cleared.current = null;
    }
    redraw();
    sync();
  }

  function redoStroke() {
    const again = redo.current.pop();
    if (again) strokes.current.push(again);
    redraw();
    sync();
  }

  function clearAll() {
    if (strokes.current.length === 0) return;
    cleared.current = strokes.current;
    strokes.current = [];
    redo.current = [];
    redraw();
    sync();
  }

  function removeSelected() {
    const item = items.current.find((entry) => entry.id === selectedId.current);
    if (!item || isLocked(item, strokes.current.length)) return;
    items.current = items.current.filter((entry) => entry.id !== item.id);
    bitmaps.current.get(item.id)?.close?.();
    bitmaps.current.delete(item.id);
    selectedId.current = null;
    sync();
    schedule();
  }

  function done() {
    const picture = ink.current;
    if (!picture || strokes.current.length === 0) return;
    const content = boundsOf([...items.current, ...strokes.current.flatMap((stroke) => strokeBounds(stroke) ?? [])]);
    if (!content) return;
    const plan = exportPlan(content, undefined, items.current.length > 0 ? 0 : 40);
    const out = document.createElement('canvas');
    out.width = plan.width;
    out.height = plan.height;
    const ctx = out.getContext('2d');
    if (!ctx) return setProblem('This device could not save the sketch.');
    const k = plan.width / plan.source.width;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, plan.width, plan.height);
    for (const item of items.current) {
      const bitmap = bitmaps.current.get(item.id);
      if (bitmap) {
        const part = sourceOf(item.crop, bitmap);
        ctx.drawImage(bitmap, part.x, part.y, part.width, part.height, (item.x - plan.source.x) * k, (item.y - plan.source.y) * k, item.width * k, item.height * k);
      }
    }
    ctx.drawImage(picture, plan.source.x, plan.source.y, plan.source.width, plan.source.height, 0, 0, plan.width, plan.height);
    out.toBlob((blob) => {
      if (!blob) return setProblem('This device could not save the sketch.');
      onDone(new File([blob], sketchFileName(position), { type: 'image/png' }));
    }, 'image/png');
  }

  const button = 'pcpc-btn pcpc-btn-secondary min-h-10 shrink-0 whitespace-nowrap px-3 text-xs disabled:opacity-50';
  return createPortal(
    <div ref={rootRef} tabIndex={-1} role="dialog" aria-modal="true" aria-label="Sketch" className="fixed inset-0 z-[70] flex flex-col bg-background pt-[env(safe-area-inset-top)] pr-[env(safe-area-inset-right)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] outline-none">
      <div className="flex flex-nowrap items-center justify-between gap-1 border-b border-border p-1">
        <div className="flex min-w-0 flex-nowrap items-center gap-1 overflow-x-auto">
          <h2 className="hidden px-2 text-sm font-bold md:block">Sketch board</h2>
          <button type="button" aria-expanded={adding} className={chip(adding)} onClick={() => setAdding((open) => !open)}>Add</button>
          <button type="button" className={button} aria-label="Zoom out" onClick={() => zoomBy(1 / 1.3)}>−</button>
          <button type="button" className={button} aria-label="Zoom in" onClick={() => zoomBy(1.3)}>+</button>
          <button type="button" className={button} onClick={fitAll}>Fit</button>
          <button type="button" aria-expanded={toolsOpen} className={chip(toolsOpen)} onClick={() => setToolsOpen((open) => !open)}>Tools</button>
        </div>
        <div className="flex shrink-0 gap-1">
          <button type="button" className={button} onClick={cancel}>Cancel</button>
          <button type="button" className="pcpc-btn pcpc-btn-primary min-h-10 shrink-0 whitespace-nowrap px-3 text-xs disabled:opacity-50" disabled={counts.strokes === 0} onClick={done}>Use this sketch</button>
        </div>
      </div>

      {adding && (
        <div className="flex flex-nowrap items-center gap-1 overflow-x-auto border-b border-border bg-sunken p-1" role="group" aria-label="Add to the board">
          <button type="button" className={button} onClick={() => place('sheet', blankSheet(window.innerWidth, window.innerHeight))}>Blank sheet</button>
          <button type="button" className={button} disabled={busy} onClick={() => photoInput.current?.click()}>Photo</button>
          <button type="button" className={button} disabled={busy} onClick={() => pdfInput.current?.click()}>PDF</button>
          <span className="hidden whitespace-nowrap text-xs text-muted-foreground sm:inline">A photo from your camera or gallery, or a PDF page. Or just draw on the empty board.</span>
        </div>
      )}
      <input ref={pdfInput} type="file" accept="application/pdf,.pdf" className="sr-only" tabIndex={-1} aria-label="Choose a PDF" data-testid="sketch-pdf" onChange={(event) => { void addPdf(event.target.files?.[0]); event.target.value = ''; }} />
      <input ref={photoInput} type="file" accept="image/*" className="sr-only" tabIndex={-1} aria-label="Choose a photo" data-testid="sketch-photo" onChange={(event) => { void addPhoto(event.target.files?.[0]); event.target.value = ''; }} />

      {confirmDiscard && (
        <div role="alertdialog" aria-label="Discard this sketch?" className="flex flex-wrap items-center gap-2 border-b border-border bg-sunken p-2 text-xs">
          <span className="font-bold">Discard this sketch? What you added and drew will be lost.</span>
          <button type="button" className={button} onClick={() => setConfirmDiscard(false)}>Keep drawing</button>
          <button type="button" className="pcpc-btn pcpc-btn-primary min-h-11 text-xs" onClick={onCancel}>Discard</button>
        </div>
      )}

      <div className="relative min-h-0 flex-1 overflow-hidden bg-sunken">
        <canvas
          ref={canvasRef}
          role="img"
          aria-label="Sketch board. Draw with a finger, a pen or a mouse. Add a blank sheet or a photo from the Add button."
          data-testid="sketch-canvas"
          className="absolute inset-0 h-full w-full cursor-crosshair"
          style={{ touchAction: 'none' }}
        />
        {counts.items === 0 && counts.strokes === 0 && !busy && (
          <p className="pointer-events-none absolute inset-x-0 top-3 mx-auto w-fit max-w-[90%] rounded-md bg-card/90 px-3 py-1.5 text-center text-xs shadow">Draw anywhere, or press Add for a blank sheet or a photo.</p>
        )}
        {busy && <p role="status" className="absolute inset-x-0 top-3 mx-auto w-fit rounded-md bg-card px-3 py-1.5 text-xs shadow">Opening...</p>}
        {pdf && <PdfPagePicker document={pdf.document} name={pdf.name} onPick={(page) => void pickPdfPage(page)} onCancel={dropPdf} />}
      </div>
      {problem && <p role="alert" className="border-t border-border bg-card px-3 py-1.5 text-xs text-danger">{problem}</p>}
      {notice && !penOnly && <p role="status" className="border-t border-border bg-sunken px-3 py-1.5 text-xs">{notice}</p>}
      {penOnly && (
        <p role="status" className="flex flex-wrap items-center gap-2 border-t border-border bg-sunken px-3 py-1.5 text-xs">
          A pen is in use, so your fingers look around the board instead of drawing.
          <button type="button" className={button} onClick={() => { fingerAllowed.current = true; setPenOnly(false); }}>Draw with my finger too</button>
        </p>
      )}

      {toolsOpen && (
      <div className="border-t border-border bg-card">
        <div className="flex flex-nowrap items-center gap-1 overflow-x-auto p-1">
          <div className="flex shrink-0 gap-1" role="group" aria-label="Tool">
            <button type="button" aria-pressed={choice.tool === 'brush'} className={chip(choice.tool === 'brush')} onClick={() => chooseTool('brush')}>Draw</button>
            <button type="button" aria-pressed={choice.tool === 'eraser'} className={chip(choice.tool === 'eraser')} onClick={() => chooseTool('eraser')}>Eraser</button>
            <button type="button" aria-pressed={choice.tool === 'select'} className={chip(choice.tool === 'select')} onClick={() => chooseTool('select')}>Move sheets</button>
            <button type="button" aria-pressed={choice.tool === 'hand'} className={chip(choice.tool === 'hand')} onClick={() => chooseTool('hand')}>Move view</button>
          </div>
          <span aria-hidden="true" className="mx-1 h-6 w-px shrink-0 bg-border" />
          <button type="button" className={button} disabled={counts.strokes === 0 && !canRestore} onClick={undo}>Undo</button>
          <button type="button" className={button} disabled={counts.redo === 0} onClick={redoStroke}>Redo</button>
          <button type="button" className={button} disabled={counts.strokes === 0} onClick={clearAll}>Clear</button>
        </div>
        <div className="overflow-x-auto border-t border-border/60 p-1">
          <SketchTools choice={choice} recent={recent} selected={selected} cropping={cropping} onCrop={startCrop} onApplyCrop={applyCrop} onCancelCrop={stopCropping} onChange={(patch) => setChoice({ ...choice, ...patch, ...(patch.brush || patch.colour || patch.size ? { tool: 'brush' } : {}) })} onRemove={removeSelected} />
        </div>
      </div>
      )}
    </div>,
    document.body,
  );
}
