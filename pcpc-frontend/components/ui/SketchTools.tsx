'use client';

import { useState } from 'react';

import { BRUSH_SIZE, ERASER_SIZES, ITEM_LABEL, SKETCH_BRUSHES, SKETCH_COLOURS, brushOf, type EraserSizeKey, type ItemKind, type SketchBrushKey, type SketchTool } from '@/lib/sketch';

export const toggle = (active: boolean) => `pcpc-btn min-h-11 text-xs ${active ? 'pcpc-btn-primary font-bold' : 'pcpc-btn-secondary'}`;
/** The same, slimmer: the sketch board's tools wrap onto the next row, so every tool is on screen at once with nothing to drag. */
export const chip = (active: boolean) => `pcpc-btn min-h-9 shrink-0 whitespace-nowrap px-2.5 text-xs ${active ? 'pcpc-btn-primary font-bold' : 'pcpc-btn-secondary'}`;

export interface ToolChoice {
  tool: SketchTool;
  brush: SketchBrushKey;
  colour: string;
  size: number;
  eraser: EraserSizeKey;
}

interface Props {
  choice: ToolChoice;
  recent: string[];
  selected: { kind: ItemKind; locked: boolean } | null;
  cropping: boolean;
  onCrop: () => void;
  onApplyCrop: () => void;
  onCancelCrop: () => void;
  onChange: (patch: Partial<ToolChoice>) => void;
  onRemove: () => void;
}

/** The settings of whichever tool is in hand: brushes, size and colour for drawing; the four erasers; what to do with a chosen sheet or photo. */
export function SketchTools({ choice, recent, selected, cropping, onCrop, onApplyCrop, onCancelCrop, onChange, onRemove }: Props) {
  const [paletteOpen, setPaletteOpen] = useState(false);
  if (choice.tool === 'eraser') {
    return (
      <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Eraser size">
        {ERASER_SIZES.map((entry) => (
          <button key={entry.key} type="button" aria-pressed={choice.eraser === entry.key} className={chip(choice.eraser === entry.key)} onClick={() => onChange({ eraser: entry.key })}>
            {entry.label}
          </button>
        ))}
        <span className="shrink-0 whitespace-nowrap text-xs text-muted-foreground">Rubs out your drawing only.</span>
      </div>
    );
  }
  if (choice.tool === 'select') {
    if (cropping) {
      return (
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <span className="shrink-0 whitespace-nowrap text-muted-foreground">Drag the frame inward; dimmed parts are cut away.</span>
          <button type="button" className="pcpc-btn pcpc-btn-primary min-h-9 shrink-0 text-xs" onClick={onApplyCrop}>Apply crop</button>
          <button type="button" className="pcpc-btn pcpc-btn-secondary min-h-9 shrink-0 text-xs" onClick={onCancelCrop}>Cancel crop</button>
        </div>
      );
    }
    return (
      <div className="flex flex-wrap items-center gap-1.5 text-xs">
        {selected ? (
          <>
            <span className="shrink-0 font-bold">{selected.kind === 'photo' ? 'Photo' : selected.kind === 'pdf' ? 'PDF page' : 'Sheet'} chosen.</span>
            <span className="shrink-0 whitespace-nowrap text-muted-foreground">{selected.locked ? 'Fixed once you draw. Undo to move it.' : 'Drag to move, drag the corner to resize.'}</span>
            <button type="button" className="pcpc-btn pcpc-btn-secondary min-h-9 shrink-0 text-xs" disabled={selected.locked} onClick={onCrop}>Crop</button>
            <button type="button" className="pcpc-btn pcpc-btn-secondary min-h-9 shrink-0 whitespace-nowrap text-xs" disabled={selected.locked} onClick={onRemove}>
              Remove {ITEM_LABEL[selected.kind]}
            </button>
          </>
        ) : (
          <span className="shrink-0 whitespace-nowrap text-muted-foreground">Tap a sheet or photo to move, resize or crop it.</span>
        )}
      </div>
    );
  }
  if (choice.tool === 'hand') return <p className="text-xs text-muted-foreground">Drag to look around. Pinch, or use + and −, to zoom.</p>;

  const brush = brushOf(choice.brush);
  const dot = Math.min(28, Math.max(3, choice.size * brush.scale));
  const swatch = (active: boolean) => `size-9 shrink-0 rounded-full border-2 ${active ? 'border-primary ring-2 ring-primary/40' : 'border-border'}`;
  const named = SKETCH_COLOURS.find((entry) => entry.value === choice.colour)?.label ?? 'Custom';
  return (
    <div className="relative flex flex-wrap items-center gap-x-3 gap-y-1">
      <div className="flex flex-wrap gap-1" role="group" aria-label="Brush">
        {SKETCH_BRUSHES.map((entry) => (
          <button key={entry.key} type="button" aria-pressed={choice.brush === entry.key} className={chip(choice.brush === entry.key)} onClick={() => onChange({ brush: entry.key })}>
            {entry.label}
          </button>
        ))}
      </div>
      <label className="flex shrink-0 items-center gap-2 text-xs">
        <span className="font-bold">Size</span>
        <input type="range" min={BRUSH_SIZE.min} max={BRUSH_SIZE.max} value={choice.size} aria-label="Brush size" className="min-h-9 w-24" onChange={(event) => onChange({ size: Number(event.target.value) })} />
        <span aria-hidden="true" className="flex size-7 items-center justify-center">
          <span className="rounded-full" style={{ width: dot, height: dot, background: choice.colour, opacity: brush.alpha, border: '1px solid rgba(0,0,0,.25)' }} />
        </span>
      </label>
      {/* Only the colour in hand shows here; the whole palette opens over the board when asked for. */}
      <button type="button" aria-expanded={paletteOpen} aria-label={`Colour: ${named}`} className={`${chip(paletteOpen)} flex items-center gap-1.5`} onClick={() => setPaletteOpen((open) => !open)}>
        <span aria-hidden="true" className="size-5 rounded-full border border-black/30" style={{ background: choice.colour }} />
        Colour
      </button>
      {paletteOpen && (
        <div className="absolute bottom-full left-0 z-10 mb-1 flex max-w-full flex-wrap items-center gap-1.5 rounded-md border border-border bg-card p-2 shadow-lg" role="group" aria-label="Colour">
          {SKETCH_COLOURS.map((entry) => (
            <button key={entry.key} type="button" aria-label={entry.label} aria-pressed={choice.colour === entry.value} title={entry.label} className={swatch(choice.colour === entry.value)} style={{ background: entry.value }} onClick={() => { onChange({ colour: entry.value }); setPaletteOpen(false); }} />
          ))}
          {recent.map((value) => (
            <button key={value} type="button" aria-label={`Recent colour ${value}`} aria-pressed={choice.colour === value} className={swatch(choice.colour === value)} style={{ background: value }} onClick={() => { onChange({ colour: value }); setPaletteOpen(false); }} />
          ))}
          <label className="flex shrink-0 items-center gap-1 text-xs font-bold">
            Any colour
            <input type="color" aria-label="Choose any colour" value={/^#[0-9a-f]{6}$/i.test(choice.colour) ? choice.colour : '#111827'} className="size-9 shrink-0 cursor-pointer rounded border border-border bg-transparent p-0" onChange={(event) => onChange({ colour: event.target.value })} />
          </label>
          <button type="button" className="pcpc-btn pcpc-btn-secondary min-h-9 px-2.5 text-xs" onClick={() => setPaletteOpen(false)}>Done</button>
        </div>
      )}
    </div>
  );
}
