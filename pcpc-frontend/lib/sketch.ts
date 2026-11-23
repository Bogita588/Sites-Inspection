/**
 * Sketching: the parts of the sketch board that need no screen, so they can be tested alone. The board is one big canvas. Sheets and photos
 * are placed on it as rectangles, and the drawing (a list of strokes) goes over all of it, wherever it is. Every position here is in the
 * board's own pixels, not the screen's.
 */

export interface Point {
  x: number;
  y: number;
}
export interface Rect extends Point {
  width: number;
  height: number;
}

/** The size of the board. Big enough for a few sheets side by side; small enough for a phone to hold in memory. */
export const BOARD = { width: 3200, height: 2400 } as const;

/** The colours on offer. The name is shown with the swatch, so colour is never the only way to tell them apart. Any other colour is one tap away. */
export const SKETCH_COLOURS = [
  { key: 'black', label: 'Black', value: '#111827' },
  { key: 'grey', label: 'Grey', value: '#6b7280' },
  { key: 'white', label: 'White', value: '#ffffff' },
  { key: 'red', label: 'Red', value: '#c1121f' },
  { key: 'orange', label: 'Orange', value: '#ea580c' },
  { key: 'yellow', label: 'Yellow', value: '#facc15' },
  { key: 'green', label: 'Green', value: '#15803d' },
  { key: 'teal', label: 'Teal', value: '#0f766e' },
  { key: 'blue', label: 'Blue', value: '#1d4ed8' },
  { key: 'purple', label: 'Purple', value: '#7e22ce' },
  { key: 'pink', label: 'Pink', value: '#db2777' },
  { key: 'brown', label: 'Brown', value: '#78350f' },
] as const;
export const DEFAULT_COLOUR = SKETCH_COLOURS[0].value;

/**
 * The brushes. `scale` turns the size slider into the line's width, `alpha` is how solid it is, and `kind` says how it is laid down: a
 * continuous line, or a scatter of tiny dots that gives pencil and charcoal their grain.
 */
export const SKETCH_BRUSHES = [
  { key: 'pen', label: 'Pen', scale: 1, alpha: 1, kind: 'line' },
  { key: 'pencil', label: 'Pencil', scale: 0.9, alpha: 0.8, kind: 'grain' },
  { key: 'marker', label: 'Marker', scale: 2, alpha: 0.9, kind: 'line' },
  { key: 'highlighter', label: 'Highlighter', scale: 4, alpha: 0.35, kind: 'line' },
  { key: 'charcoal', label: 'Charcoal', scale: 2.5, alpha: 0.7, kind: 'grain' },
] as const;
export type SketchBrushKey = (typeof SKETCH_BRUSHES)[number]['key'];
export const brushOf = (key: SketchBrushKey) => SKETCH_BRUSHES.find((entry) => entry.key === key) ?? SKETCH_BRUSHES[0];

export const BRUSH_SIZE = { min: 2, max: 40, start: 6 } as const;

/** Four erasers, in board pixels across. The eraser rubs out the drawing only: a photo or sheet underneath stays. */
export const ERASER_SIZES = [
  { key: 'small', label: 'Small', size: 12 },
  { key: 'medium', label: 'Medium', size: 28 },
  { key: 'large', label: 'Large', size: 60 },
  { key: 'xlarge', label: 'Extra large', size: 120 },
] as const;
export type EraserSizeKey = (typeof ERASER_SIZES)[number]['key'];

export type SketchTool = 'select' | 'brush' | 'eraser' | 'hand';

export interface SketchPoint extends Point {
  /** 0 to 1 from a pen that reports pressure; absent for a finger or a mouse. */
  pressure?: number;
}

export interface SketchStroke {
  tool: 'brush' | 'eraser';
  brush: SketchBrushKey;
  colour: string;
  /** What the slider said: the brush's width before its own scale. For the eraser, its width. */
  size: number;
  /** 'pen', 'touch' or 'mouse': a pen's pressure shapes its line when the stroke is drawn again (after an undo). */
  pointerType?: string;
  /** Makes the grain of pencil and charcoal come out the same every time the stroke is drawn again. */
  seed: number;
  points: SketchPoint[];
}

/** The longest side of a saved sketch. Big enough to read a dimension written on it, small enough to upload on a weak signal. */
export const SKETCH_MAX_SIDE = 1600;
/** A blank sheet: landscape, like a page of the manual. */
export const BLANK_SKETCH = { width: 1600, height: 1000 } as const;
/** A blank sheet for a phone held upright: portrait, so it fills the screen instead of a strip across it. */
export const BLANK_SKETCH_PORTRAIT = { width: 1000, height: 1300 } as const;
export const MAX_SKETCHES = 6;

/** The blank sheet that suits the screen it is drawn on. */
export function blankSheet(viewportWidth: number, viewportHeight: number): { width: number; height: number } {
  return viewportHeight > viewportWidth ? { ...BLANK_SKETCH_PORTRAIT } : { ...BLANK_SKETCH };
}

/** The size of a photo when it is placed: scaled down to the longest side, never up, and never to nothing. */
export function fitWithin(width: number, height: number, maxSide: number = SKETCH_MAX_SIDE): { width: number; height: number } {
  if (!(width > 0) || !(height > 0)) return { ...BLANK_SKETCH };
  const scale = Math.min(1, maxSide / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/**
 * The width of one segment. A pen (an S Pen, an Apple Pencil) that reports pressure draws thinner when light and bolder when pressed, with
 * the pen and the pencil; a finger or a mouse reports a fixed value, so its line stays even.
 */
export function segmentWidth(stroke: Pick<SketchStroke, 'tool' | 'brush' | 'size'>, pointerType: string | undefined, pressure: number | undefined): number {
  if (stroke.tool === 'eraser') return stroke.size;
  const base = stroke.size * brushOf(stroke.brush).scale;
  const sensitive = stroke.brush === 'pen' || stroke.brush === 'pencil';
  if (sensitive && pointerType === 'pen' && typeof pressure === 'number' && pressure > 0) return base * (0.4 + 1.2 * Math.min(1, pressure));
  return base;
}

/** Whether the pointer is a hand or pen on a screen, or a mouse button that is down. A mouse that is only moving does not draw. */
export function isDrawingPointer(event: { pointerType?: string; buttons?: number }): boolean {
  if (event.pointerType === 'mouse') return (event.buttons ?? 0) > 0;
  return true;
}

/** The name given to the file of the nth sketch. */
export const sketchFileName = (position: number): string => `sketch-${position}.png`;

/* ------------------------------------ the view ------------------------------------ */

/** How the board sits on the screen: a board point (bx, by) is at (bx * scale + x, by * scale + y). */
export interface View {
  scale: number;
  x: number;
  y: number;
}
export const MIN_SCALE = 0.1;
export const MAX_SCALE = 8;
export const clampScale = (scale: number): number => Math.min(MAX_SCALE, Math.max(MIN_SCALE, scale));

/** Where a place on the screen (relative to the canvas) is on the board. */
export function toBoardPoint(screen: Point, view: View): Point {
  return { x: (screen.x - view.x) / view.scale, y: (screen.y - view.y) / view.scale };
}

/** Zooms by a factor around a place on the screen, so that place stays under the finger. */
export function zoomAt(view: View, factor: number, anchor: Point): View {
  const scale = clampScale(view.scale * factor);
  const ratio = scale / view.scale;
  return { scale, x: anchor.x - (anchor.x - view.x) * ratio, y: anchor.y - (anchor.y - view.y) * ratio };
}

/** The view that shows a part of the board as large as the screen allows, centred. */
export function fitView(rect: Rect, viewport: { width: number; height: number }, margin = 24): View {
  const scale = clampScale(Math.min((viewport.width - 2 * margin) / rect.width, (viewport.height - 2 * margin) / rect.height));
  return { scale, x: (viewport.width - rect.width * scale) / 2 - rect.x * scale, y: (viewport.height - rect.height * scale) / 2 - rect.y * scale };
}

/** The part of the board shown when it is empty: the middle, where the first sheet will land. */
export const HOME_RECT: Rect = { x: (BOARD.width - BLANK_SKETCH.width) / 2, y: (BOARD.height - BLANK_SKETCH.height) / 2, ...BLANK_SKETCH };

/* ------------------------------------ sheets and photos ------------------------------------ */

/** The part of a photo that is shown, as fractions of the whole picture: from (u, v), w wide and h tall. Absent means all of it. */
export interface Crop {
  u: number;
  v: number;
  w: number;
  h: number;
}

export type ItemKind = 'sheet' | 'photo' | 'pdf';
export const ITEM_LABEL: Record<ItemKind, string> = { sheet: 'sheet', photo: 'photo', pdf: 'PDF page' };

export interface BoardItem extends Rect {
  id: number;
  kind: ItemKind;
  crop?: Crop;
  /** How many strokes there were when it was put on the board. Once more have been drawn, it stays where it is. */
  addedAt: number;
}

/** A sheet or photo is fixed once the drawing has begun over it; undoing the drawing frees it again. */
export const isLocked = (item: Pick<BoardItem, 'addedAt'>, strokeCount: number): boolean => strokeCount > item.addedAt;

/** The sheet or photo on top at a place on the board. */
export function itemAt(items: BoardItem[], point: Point): BoardItem | undefined {
  for (let index = items.length - 1; index >= 0; index -= 1) {
    const item = items[index]!;
    if (point.x >= item.x && point.x <= item.x + item.width && point.y >= item.y && point.y <= item.y + item.height) return item;
  }
  return undefined;
}

export function boundsOf(rects: Rect[]): Rect | null {
  if (rects.length === 0) return null;
  const left = Math.min(...rects.map((r) => r.x));
  const top = Math.min(...rects.map((r) => r.y));
  const right = Math.max(...rects.map((r) => r.x + r.width));
  const bottom = Math.max(...rects.map((r) => r.y + r.height));
  return { x: left, y: top, width: right - left, height: bottom - top };
}

/** The room a stroke takes, including the width of the line. */
export function strokeBounds(stroke: SketchStroke): Rect | null {
  if (stroke.points.length === 0) return null;
  const pad = segmentWidth(stroke, undefined, undefined) / 2 + 2;
  const xs = stroke.points.map((p) => p.x);
  const ys = stroke.points.map((p) => p.y);
  const left = Math.min(...xs) - pad;
  const top = Math.min(...ys) - pad;
  return { x: left, y: top, width: Math.max(...xs) + pad - left, height: Math.max(...ys) + pad - top };
}

const MIN_ROOM = 400;
const fitInto = (size: { width: number; height: number }, maxWidth: number, maxHeight: number) => {
  const scale = Math.min(1, maxWidth / size.width, maxHeight / size.height);
  return { width: Math.max(1, Math.round(size.width * scale)), height: Math.max(1, Math.round(size.height * scale)) };
};
const between = (value: number, low: number, high: number) => Math.round(Math.min(Math.max(value, low), Math.max(low, high)));

/**
 * Where the next sheet or photo goes. The first one is centred. Later ones go to the right of what is there, then below, shrunk if they
 * must be to fit; when the board is full they are laid over the last one, a little to the side, to be moved.
 */
export function placeNext(existing: Rect[], natural: { width: number; height: number }, board: { width: number; height: number } = BOARD, gap = 60): Rect {
  const content = boundsOf(existing);
  if (!content) {
    const size = fitInto(natural, board.width - 2 * gap, board.height - 2 * gap);
    return { x: Math.round((board.width - size.width) / 2), y: Math.round((board.height - size.height) / 2), ...size };
  }
  const right = content.x + content.width + gap;
  if (board.width - right - gap >= MIN_ROOM) {
    const size = fitInto(natural, board.width - right - gap, board.height - 2 * gap);
    return { x: right, y: between(content.y, gap, board.height - gap - size.height), ...size };
  }
  const below = content.y + content.height + gap;
  if (board.height - below - gap >= MIN_ROOM * 0.75) {
    const size = fitInto(natural, board.width - 2 * gap, board.height - below - gap);
    return { x: between(content.x, gap, board.width - gap - size.width), y: below, ...size };
  }
  const size = fitInto(natural, board.width / 2, board.height / 2);
  const last = existing[existing.length - 1]!;
  return { x: between(last.x + 80, gap, board.width - gap - size.width), y: between(last.y + 80, gap, board.height - gap - size.height), ...size };
}

const MIN_ITEM_SIDE = 120;
/** The new size of an item whose bottom-right corner is dragged to a place, shape kept, inside the board. */
export function resizeItem(item: Rect, corner: Point, board: { width: number; height: number } = BOARD): { width: number; height: number } {
  const aspect = item.width / item.height;
  const wanted = Math.max(corner.x - item.x, (corner.y - item.y) * aspect);
  const widest = Math.min(board.width - item.x, (board.height - item.y) * aspect);
  const minWidth = Math.max(MIN_ITEM_SIDE, MIN_ITEM_SIDE * aspect);
  const width = Math.min(Math.max(wanted, minWidth), Math.max(minWidth, widest));
  return { width: Math.round(width), height: Math.round(width / aspect) };
}

/** The new place of an item dragged by some distance, kept inside the board. */
export function moveItem(item: Rect, dx: number, dy: number, board: { width: number; height: number } = BOARD): Point {
  return { x: between(item.x + dx, 0, board.width - item.width), y: between(item.y + dy, 0, board.height - item.height) };
}

/** What part of the board is saved, and how big the picture is: everything on the board, scaled down to the longest side. */
export function exportPlan(content: Rect, maxSide: number = SKETCH_MAX_SIDE, margin = 0): { source: Rect; width: number; height: number } {
  const left = Math.max(0, content.x - margin);
  const top = Math.max(0, content.y - margin);
  const right = Math.min(BOARD.width, content.x + content.width + margin);
  const bottom = Math.min(BOARD.height, content.y + content.height + margin);
  const source = { x: left, y: top, width: Math.max(1, right - left), height: Math.max(1, bottom - top) };
  const scale = Math.min(1, maxSide / Math.max(source.width, source.height));
  return { source, width: Math.max(1, Math.round(source.width * scale)), height: Math.max(1, Math.round(source.height * scale)) };
}

/* ------------------------------------ cropping ------------------------------------ */

export type CropSide = 'left' | 'right' | 'top' | 'bottom';
export const MIN_CROP_SIDE = 60;

/** Which edges of the crop frame are at a place on the board (two at a corner), within a distance. */
export function cropSidesAt(frame: Rect, point: Point, reach: number): CropSide[] {
  const inX = point.x >= frame.x - reach && point.x <= frame.x + frame.width + reach;
  const inY = point.y >= frame.y - reach && point.y <= frame.y + frame.height + reach;
  const sides: CropSide[] = [];
  if (inY && Math.abs(point.x - frame.x) <= reach) sides.push('left');
  if (inY && Math.abs(point.x - (frame.x + frame.width)) <= reach) sides.push('right');
  if (inX && Math.abs(point.y - frame.y) <= reach) sides.push('top');
  if (inX && Math.abs(point.y - (frame.y + frame.height)) <= reach) sides.push('bottom');
  return sides;
}

/** The crop frame with some of its edges dragged to a place, never past the picture and never smaller than a small square. */
export function dragCropSides(frame: Rect, within: Rect, sides: CropSide[], to: Point, min = MIN_CROP_SIDE): Rect {
  let left = frame.x;
  let top = frame.y;
  let right = frame.x + frame.width;
  let bottom = frame.y + frame.height;
  if (sides.includes('left')) left = Math.min(Math.max(to.x, within.x), right - min);
  if (sides.includes('right')) right = Math.max(Math.min(to.x, within.x + within.width), left + min);
  if (sides.includes('top')) top = Math.min(Math.max(to.y, within.y), bottom - min);
  if (sides.includes('bottom')) bottom = Math.max(Math.min(to.y, within.y + within.height), top + min);
  return { x: left, y: top, width: right - left, height: bottom - top };
}

/** The item cut down to a frame inside it. What was left of the frame stays exactly where it was on the board. */
export function cropItem(item: BoardItem, frame: Rect): BoardItem {
  const left = Math.min(Math.max(frame.x, item.x), item.x + item.width - 1);
  const top = Math.min(Math.max(frame.y, item.y), item.y + item.height - 1);
  const width = Math.max(1, Math.min(frame.width, item.x + item.width - left));
  const height = Math.max(1, Math.min(frame.height, item.y + item.height - top));
  const was = item.crop ?? { u: 0, v: 0, w: 1, h: 1 };
  return {
    ...item,
    x: left,
    y: top,
    width,
    height,
    crop: {
      u: was.u + ((left - item.x) / item.width) * was.w,
      v: was.v + ((top - item.y) / item.height) * was.h,
      w: (width / item.width) * was.w,
      h: (height / item.height) * was.h,
    },
  };
}

/** The part of a picture, in its own pixels, that an item shows. */
export function sourceOf(crop: Crop | undefined, picture: { width: number; height: number }): Rect {
  const c = crop ?? { u: 0, v: 0, w: 1, h: 1 };
  return { x: c.u * picture.width, y: c.v * picture.height, width: c.w * picture.width, height: c.h * picture.height };
}
