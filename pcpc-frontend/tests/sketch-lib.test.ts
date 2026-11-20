import { describe, expect, it } from 'vitest';

import { BLANK_SKETCH, blankSheet, fitWithin, isDrawingPointer, segmentWidth, sketchFileName, SKETCH_COLOURS, toPadPoint } from '@/lib/sketch';

describe('sketch helpers', () => {
  it('scales a photo down to the longest side, keeps its shape, and never scales up', () => {
    expect(fitWithin(4000, 3000)).toEqual({ width: 1600, height: 1200 });
    expect(fitWithin(3000, 4000)).toEqual({ width: 1200, height: 1600 });
    expect(fitWithin(800, 600)).toEqual({ width: 800, height: 600 });
  });

  it('falls back to a blank sheet when the photo has no size', () => {
    expect(fitWithin(0, 0)).toEqual({ ...BLANK_SKETCH });
  });

  it('draws a finger and a mouse at an even width, and a pen by its pressure', () => {
    const pen = { tool: 'pen', width: 4 } as const;
    expect(segmentWidth(pen, 'touch', 0.9)).toBe(4);
    expect(segmentWidth(pen, 'mouse', undefined)).toBe(4);
    const light = segmentWidth(pen, 'pen', 0.1);
    const hard = segmentWidth(pen, 'pen', 1);
    expect(light).toBeLessThan(4);
    expect(hard).toBeGreaterThan(4);
    expect(segmentWidth(pen, 'pen', 0)).toBe(4);
  });

  it('rubs out with a wider line than it draws with', () => {
    expect(segmentWidth({ tool: 'eraser', width: 4 }, 'touch', undefined)).toBeGreaterThan(4);
  });

  it('lets a mouse draw only while a button is down, and a finger or pen always', () => {
    expect(isDrawingPointer({ pointerType: 'mouse', buttons: 0 })).toBe(false);
    expect(isDrawingPointer({ pointerType: 'mouse', buttons: 1 })).toBe(true);
    expect(isDrawingPointer({ pointerType: 'touch', buttons: 0 })).toBe(true);
    expect(isDrawingPointer({ pointerType: 'pen', buttons: 0 })).toBe(true);
  });

  it('turns a place on the screen into a place on the sheet', () => {
    expect(toPadPoint({ x: 150, y: 120 }, { left: 50, top: 20, width: 200, height: 100 }, { width: 1600, height: 1000 })).toEqual({ x: 800, y: 1000 });
    expect(toPadPoint({ x: 5, y: 5 }, { left: 0, top: 0, width: 0, height: 0 }, { width: 100, height: 100 })).toEqual({ x: 500, y: 500 });
  });

  it('gives an upright phone a portrait sheet, and a wide screen a landscape one', () => {
    expect(blankSheet(390, 844)).toEqual({ width: 1000, height: 1300 });
    expect(blankSheet(1280, 800)).toEqual({ ...BLANK_SKETCH });
  });

  it('names the colours in words and the files by their number', () => {
    expect(SKETCH_COLOURS.map((entry) => entry.label)).toEqual(['Black', 'Red', 'Blue']);
    expect(sketchFileName(2)).toBe('sketch-2.png');
  });
});
