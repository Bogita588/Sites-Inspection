import { describe, expect, it } from 'vitest';

import { makeRng, usesLiveLayer } from '@/lib/sketch-draw';
import {
  BLANK_SKETCH,
  BOARD,
  SKETCH_BRUSHES,
  SKETCH_COLOURS,
  blankSheet,
  boundsOf,
  cropItem,
  cropSidesAt,
  dragCropSides,
  sourceOf,
  exportPlan,
  fitView,
  fitWithin,
  isDrawingPointer,
  isLocked,
  itemAt,
  moveItem,
  placeNext,
  resizeItem,
  segmentWidth,
  sketchFileName,
  strokeBounds,
  toBoardPoint,
  zoomAt,
  type BoardItem,
  type SketchStroke,
} from '@/lib/sketch';

const stroke = (over: Partial<SketchStroke> = {}): SketchStroke => ({ tool: 'brush', brush: 'pen', colour: '#000000', size: 4, seed: 1, points: [{ x: 10, y: 10 }, { x: 50, y: 30 }], ...over });

describe('sketch helpers', () => {
  it('scales a photo down to the longest side, keeps its shape, and never scales up', () => {
    expect(fitWithin(4000, 3000)).toEqual({ width: 1600, height: 1200 });
    expect(fitWithin(3000, 4000)).toEqual({ width: 1200, height: 1600 });
    expect(fitWithin(800, 600)).toEqual({ width: 800, height: 600 });
    expect(fitWithin(0, 0)).toEqual({ ...BLANK_SKETCH });
  });

  it('gives an upright phone a portrait sheet, and a wide screen a landscape one', () => {
    expect(blankSheet(390, 844)).toEqual({ width: 1000, height: 1300 });
    expect(blankSheet(1280, 800)).toEqual({ ...BLANK_SKETCH });
  });

  it('draws a finger and a mouse at an even width, and a pen by its pressure, for the pen and the pencil only', () => {
    const pen = { tool: 'brush', brush: 'pen', size: 4 } as const;
    expect(segmentWidth(pen, 'touch', 0.9)).toBe(4);
    expect(segmentWidth(pen, 'mouse', undefined)).toBe(4);
    expect(segmentWidth(pen, 'pen', 0.1)).toBeLessThan(4);
    expect(segmentWidth(pen, 'pen', 1)).toBeGreaterThan(4);
    expect(segmentWidth(pen, 'pen', 0)).toBe(4);
    expect(segmentWidth({ tool: 'brush', brush: 'marker', size: 4 }, 'pen', 1)).toBe(8);
    expect(segmentWidth({ tool: 'brush', brush: 'highlighter', size: 4 }, 'touch', undefined)).toBe(16);
  });

  it('rubs out at exactly the size chosen', () => {
    expect(segmentWidth({ tool: 'eraser', brush: 'pen', size: 60 }, 'pen', 1)).toBe(60);
  });

  it('lets a mouse draw only while a button is down, and a finger or pen always', () => {
    expect(isDrawingPointer({ pointerType: 'mouse', buttons: 0 })).toBe(false);
    expect(isDrawingPointer({ pointerType: 'mouse', buttons: 1 })).toBe(true);
    expect(isDrawingPointer({ pointerType: 'touch', buttons: 0 })).toBe(true);
  });

  it('names the colours in words and the files by their number', () => {
    expect(SKETCH_COLOURS.length).toBeGreaterThanOrEqual(12);
    expect(SKETCH_COLOURS.map((entry) => entry.label)).toEqual(expect.arrayContaining(['Black', 'Red', 'Blue', 'Yellow']));
    expect(SKETCH_BRUSHES.map((entry) => entry.label)).toEqual(['Pen', 'Pencil', 'Marker', 'Highlighter', 'Charcoal']);
    expect(sketchFileName(2)).toBe('sketch-2.png');
  });
});

describe('the view: zoom and pan', () => {
  it('turns a place on the screen into a place on the board', () => {
    expect(toBoardPoint({ x: 150, y: 120 }, { scale: 0.5, x: 50, y: 20 })).toEqual({ x: 200, y: 200 });
  });

  it('keeps the place under the finger fixed while zooming, and stops at the limits', () => {
    const view = { scale: 1, x: 10, y: 20 };
    const before = toBoardPoint({ x: 300, y: 200 }, view);
    const zoomed = zoomAt(view, 2, { x: 300, y: 200 });
    expect(zoomed.scale).toBe(2);
    expect(toBoardPoint({ x: 300, y: 200 }, zoomed)).toEqual(before);
    expect(zoomAt(view, 1000, { x: 0, y: 0 }).scale).toBe(8);
    expect(zoomAt(view, 0.00001, { x: 0, y: 0 }).scale).toBe(0.1);
  });

  it('fits a part of the board to the screen, centred', () => {
    const view = fitView({ x: 100, y: 100, width: 800, height: 400 }, { width: 400, height: 400 }, 0);
    expect(view.scale).toBe(0.5);
    expect(toBoardPoint({ x: 200, y: 200 }, view)).toEqual({ x: 500, y: 300 });
  });
});

const item = (over: Partial<BoardItem> = {}): BoardItem => ({ id: 1, kind: 'sheet', x: 100, y: 100, width: 400, height: 200, addedAt: 0, ...over });

describe('sheets and photos on the board', () => {
  it('finds the one on top at a place, and nothing on empty board', () => {
    const items = [item({ id: 1 }), item({ id: 2, x: 200, y: 150 })];
    expect(itemAt(items, { x: 250, y: 160 })?.id).toBe(2);
    expect(itemAt(items, { x: 120, y: 110 })?.id).toBe(1);
    expect(itemAt(items, { x: 3000, y: 2000 })).toBeUndefined();
  });

  it('fixes a sheet once drawing has begun over it, and frees it when that drawing is undone', () => {
    const sheet = item({ addedAt: 2 });
    expect(isLocked(sheet, 2)).toBe(false);
    expect(isLocked(sheet, 3)).toBe(true);
    expect(isLocked(sheet, 1)).toBe(false);
  });

  it('centres the first sheet, then puts the next beside it, then below, shrinking to fit', () => {
    const first = placeNext([], { width: 1600, height: 1000 });
    expect(first).toEqual({ x: 800, y: 700, width: 1600, height: 1000 });
    const second = placeNext([first], { width: 1600, height: 1000 });
    expect(second.x).toBe(2460);
    expect(second.x + second.width).toBeLessThanOrEqual(BOARD.width);
    const third = placeNext([first, second], { width: 1600, height: 1000 });
    expect(third.y).toBeGreaterThanOrEqual(first.y + first.height);
    expect(third.y + third.height).toBeLessThanOrEqual(BOARD.height);
  });

  it('lays a sheet over the last one, to be moved, when the board is full', () => {
    const full = [{ x: 60, y: 60, width: 3080, height: 2280 }];
    const next = placeNext(full, { width: 1000, height: 800 });
    expect(next.x).toBeGreaterThan(60);
    expect(next.x + next.width).toBeLessThanOrEqual(BOARD.width);
  });

  it('resizes from the corner keeping the shape, never too small or off the board', () => {
    expect(resizeItem(item(), { x: 900, y: 0 })).toEqual({ width: 800, height: 400 });
    expect(resizeItem(item(), { x: 110, y: 110 }).width).toBeGreaterThanOrEqual(120);
    const big = resizeItem(item(), { x: 99999, y: 99999 });
    expect(item().x + big.width).toBeLessThanOrEqual(BOARD.width);
    expect(item().y + big.height).toBeLessThanOrEqual(BOARD.height);
  });

  it('moves, but never off the board', () => {
    expect(moveItem(item(), 50, -30)).toEqual({ x: 150, y: 70 });
    expect(moveItem(item(), -5000, -5000)).toEqual({ x: 0, y: 0 });
    expect(moveItem(item(), 99999, 99999)).toEqual({ x: BOARD.width - 400, y: BOARD.height - 200 });
  });
});

describe('saving the board', () => {
  it('surrounds everything that is on it', () => {
    expect(boundsOf([])).toBeNull();
    expect(boundsOf([{ x: 10, y: 20, width: 100, height: 50 }, { x: 200, y: 0, width: 50, height: 50 }])).toEqual({ x: 10, y: 0, width: 240, height: 70 });
  });

  it('allows for the width of the line around a stroke', () => {
    const box = strokeBounds(stroke({ size: 10 }))!;
    expect(box.x).toBeLessThan(10);
    expect(box.x + box.width).toBeGreaterThan(50);
    expect(strokeBounds(stroke({ points: [] }))).toBeNull();
  });

  it('scales a big board down to the longest side and leaves a small one alone, inside the board', () => {
    const big = exportPlan({ x: 0, y: 0, width: 3200, height: 1600 });
    expect(big).toMatchObject({ width: 1600, height: 800 });
    const small = exportPlan({ x: 100, y: 100, width: 400, height: 300 }, undefined, 40);
    expect(small.source).toEqual({ x: 60, y: 60, width: 480, height: 380 });
    expect(small.width).toBe(480);
    expect(exportPlan({ x: -50, y: -50, width: 100, height: 100 }).source.x).toBe(0);
  });
});

describe('brushes', () => {
  it('draws the same grain every time from the same seed', () => {
    const a = makeRng(7);
    const b = makeRng(7);
    expect([a(), a(), a()]).toEqual([b(), b(), b()]);
    expect(makeRng(8)()).not.toBe(makeRng(7)());
  });

  it('puts only the see-through brushes on a spare layer', () => {
    expect(usesLiveLayer(stroke({ brush: 'highlighter' }))).toBe(true);
    expect(usesLiveLayer(stroke({ brush: 'marker' }))).toBe(true);
    expect(usesLiveLayer(stroke({ brush: 'pen' }))).toBe(false);
    expect(usesLiveLayer(stroke({ brush: 'charcoal' }))).toBe(false);
    expect(usesLiveLayer(stroke({ tool: 'eraser', brush: 'highlighter' }))).toBe(false);
  });
});

describe('cropping', () => {
  const frame = { x: 100, y: 100, width: 400, height: 200 };

  it('finds the edge or corner of the frame under a finger, and nothing away from it', () => {
    expect(cropSidesAt(frame, { x: 102, y: 200 }, 20)).toEqual(['left']);
    expect(cropSidesAt(frame, { x: 498, y: 298 }, 20)).toEqual(['right', 'bottom']);
    expect(cropSidesAt(frame, { x: 300, y: 200 }, 20)).toEqual([]);
    expect(cropSidesAt(frame, { x: 900, y: 900 }, 20)).toEqual([]);
  });

  it('drags edges inward, never past the picture and never to nothing', () => {
    expect(dragCropSides(frame, frame, ['left'], { x: 200, y: 0 })).toEqual({ x: 200, y: 100, width: 300, height: 200 });
    expect(dragCropSides(frame, frame, ['left'], { x: -500, y: 0 })).toEqual(frame);
    expect(dragCropSides(frame, frame, ['right', 'bottom'], { x: 130, y: 110 })).toEqual({ x: 100, y: 100, width: 60, height: 60 });
    expect(dragCropSides(frame, frame, ['top'], { x: 0, y: 5000 }).height).toBe(60);
  });

  it('keeps what is left of a cut photo exactly where it was, and remembers which part it shows', () => {
    const photo = item({ kind: 'photo', x: 100, y: 100, width: 400, height: 200 });
    const cut = cropItem(photo, { x: 200, y: 150, width: 200, height: 100 });
    expect(cut).toMatchObject({ x: 200, y: 150, width: 200, height: 100 });
    expect(cut.crop).toEqual({ u: 0.25, v: 0.25, w: 0.5, h: 0.5 });
    const again = cropItem(cut, { x: 300, y: 150, width: 100, height: 100 });
    expect(again.crop).toEqual({ u: 0.5, v: 0.25, w: 0.25, h: 0.5 });
    expect(sourceOf(again.crop, { width: 4000, height: 3000 })).toEqual({ x: 2000, y: 750, width: 1000, height: 1500 });
    expect(sourceOf(undefined, { width: 40, height: 30 })).toEqual({ x: 0, y: 0, width: 40, height: 30 });
  });

  it('keeps a frame that sticks out of the photo inside it', () => {
    const cut = cropItem(item(), { x: 50, y: 50, width: 9999, height: 9999 });
    expect(cut.x).toBe(100);
    expect(cut.y).toBe(100);
    expect(cut.width).toBeLessThanOrEqual(400);
  });
});
