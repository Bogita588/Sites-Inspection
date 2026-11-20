/**
 * Sketching: the parts of the sketch pad that need no screen, so they can be tested alone. A sketch is a list of strokes; each stroke is a
 * run of points in the pad's own coordinates (the size of the image that will be saved, not of the screen).
 */

export type SketchTool = 'pen' | 'eraser';

/** The colours people draw in. The name is shown beside the swatch, so colour is never the only way to tell them apart. */
export const SKETCH_COLOURS = [
  { key: 'black', label: 'Black', value: '#111827' },
  { key: 'red', label: 'Red', value: '#c1121f' },
  { key: 'blue', label: 'Blue', value: '#1d4ed8' },
] as const;

export type SketchColourKey = (typeof SKETCH_COLOURS)[number]['key'];

/** Two thicknesses are enough on site: a line, and a bold line for outlines and arrows. */
export const SKETCH_SIZES = [
  { key: 'thin', label: 'Thin', width: 3 },
  { key: 'bold', label: 'Bold', width: 8 },
] as const;

export type SketchSizeKey = (typeof SKETCH_SIZES)[number]['key'];

export interface SketchPoint {
  x: number;
  y: number;
  /** 0 to 1 from a pen that reports pressure; absent for a finger or a mouse. */
  pressure?: number;
}

export interface SketchStroke {
  tool: SketchTool;
  colour: string;
  /** The base width in image pixels. */
  width: number;
  /** 'pen', 'touch' or 'mouse': a pen's pressure shapes its line when the stroke is drawn again (after an undo). */
  pointerType?: string;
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

/** The size of a photo when it is the background: scaled down to the longest side, never up, and never to nothing. */
export function fitWithin(width: number, height: number, maxSide: number = SKETCH_MAX_SIDE): { width: number; height: number } {
  if (!(width > 0) || !(height > 0)) return { ...BLANK_SKETCH };
  const scale = Math.min(1, maxSide / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/**
 * The width of one segment. A pen (an S Pen, an Apple Pencil) that reports pressure draws thinner when light and bolder when pressed; a
 * finger or a mouse reports a fixed value, so its line stays even. The eraser is wider than the pen, so a slip is easy to rub out.
 */
export function segmentWidth(stroke: Pick<SketchStroke, 'tool' | 'width'>, pointerType: string | undefined, pressure: number | undefined): number {
  const base = stroke.tool === 'eraser' ? stroke.width * 3 : stroke.width;
  if (stroke.tool === 'pen' && pointerType === 'pen' && typeof pressure === 'number' && pressure > 0) return base * (0.4 + 1.2 * Math.min(1, pressure));
  return base;
}

/** Whether the pointer is a hand or pen on a screen, or a mouse button that is down. A mouse that is only moving does not draw. */
export function isDrawingPointer(event: { pointerType?: string; buttons?: number }): boolean {
  if (event.pointerType === 'mouse') return (event.buttons ?? 0) > 0;
  return true;
}

/** Where a pointer is in the pad's own pixels, from where it is on the screen. */
export function toPadPoint(
  client: { x: number; y: number },
  box: { left: number; top: number; width: number; height: number },
  pad: { width: number; height: number },
): { x: number; y: number } {
  const w = box.width || 1;
  const h = box.height || 1;
  return { x: ((client.x - box.left) / w) * pad.width, y: ((client.y - box.top) / h) * pad.height };
}

/** The name given to the file of the nth sketch. */
export const sketchFileName = (position: number): string => `sketch-${position}.png`;
