'use client';

import { BRUSH_SIZE, ERASER_SIZES, ITEM_LABEL, SKETCH_BRUSHES, SKETCH_COLOURS, brushOf, type EraserSizeKey, type ItemKind, type SketchBrushKey, type SketchTool } from '@/lib/sketch';

export const toggle = (active: boolean) => `pcpc-btn min-h-11 text-xs ${active ? 'pcpc-btn-primary font-bold' : 'pcpc-btn-secondary'}`;
/** The same, slimmer and never wrapping: the sketch board's tool strips scroll sideways so the drawing keeps the height. */
export const chip = (active: boolean) => `pcpc-btn min-h-10 shrink-0 whitespace-nowrap px-3 text-xs ${active ? 'pcpc-btn-primary font-bold' : 'pcpc-btn-secondary'}`;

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
  if (choice.tool === 'eraser') {
    return (
      <div className="flex w-max min-w-full flex-nowrap items-center gap-1.5" role="group" aria-label="Eraser size">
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
        <div className="flex w-max min-w-full flex-nowrap items-center gap-1.5 text-xs">
          <span className="shrink-0 whitespace-nowrap text-muted-foreground">Drag the frame inward; dimmed parts are cut away.</span>
          <button type="button" className="pcpc-btn pcpc-btn-primary min-h-10 shrink-0 text-xs" onClick={onApplyCrop}>Apply crop</button>
          <button type="button" className="pcpc-btn pcpc-btn-secondary min-h-10 shrink-0 text-xs" onClick={onCancelCrop}>Cancel crop</button>
        </div>
      );
    }
    return (
      <div className="flex w-max min-w-full flex-nowrap items-center gap-1.5 text-xs">
        {selected ? (
          <>
            <span className="shrink-0 font-bold">{selected.kind === 'photo' ? 'Photo' : selected.kind === 'pdf' ? 'PDF page' : 'Sheet'} chosen.</span>
            <span className="shrink-0 whitespace-nowrap text-muted-foreground">{selected.locked ? 'Fixed once you draw. Undo to move it.' : 'Drag to move, drag the corner to resize.'}</span>
            <button type="button" className="pcpc-btn pcpc-btn-secondary min-h-10 shrink-0 text-xs" disabled={selected.locked} onClick={onCrop}>Crop</button>
            <button type="button" className="pcpc-btn pcpc-btn-secondary min-h-10 shrink-0 whitespace-nowrap text-xs" disabled={selected.locked} onClick={onRemove}>
              Remove {ITEM_LABEL[selected.kind]}
            </button>
          </>
        ) : (
          <span className="shrink-0 whitespace-nowrap text-muted-foreground">Tap a sheet or photo to move, resize or crop it.</span>
        )}
      </div>
    );
  }
  if (choice.tool === 'hand') return <p className="whitespace-nowrap text-xs text-muted-foreground">Drag to look around. Pinch, or use + and −, to zoom.</p>;

  const brush = brushOf(choice.brush);
  const dot = Math.min(28, Math.max(3, choice.size * brush.scale));
  const swatch = (active: boolean) => `size-9 shrink-0 rounded-full border-2 ${active ? 'border-primary ring-2 ring-primary/40' : 'border-border'}`;
  return (
    <div className="flex w-max min-w-full flex-nowrap items-center gap-1.5">
      <div className="flex shrink-0 gap-1.5" role="group" aria-label="Brush">
        {SKETCH_BRUSHES.map((entry) => (
          <button key={entry.key} type="button" aria-pressed={choice.brush === entry.key} className={chip(choice.brush === entry.key)} onClick={() => onChange({ brush: entry.key })}>
            {entry.label}
          </button>
        ))}
      </div>
      <label className="flex shrink-0 items-center gap-2 pl-1 text-xs">
        <span className="font-bold">Size</span>
        <input type="range" min={BRUSH_SIZE.min} max={BRUSH_SIZE.max} value={choice.size} aria-label="Brush size" className="min-h-10 w-28" onChange={(event) => onChange({ size: Number(event.target.value) })} />
        <span aria-hidden="true" className="flex size-7 items-center justify-center">
          <span className="rounded-full" style={{ width: dot, height: dot, background: choice.colour, opacity: brush.alpha, border: '1px solid rgba(0,0,0,.25)' }} />
        </span>
      </label>
      <div className="flex shrink-0 items-center gap-1.5 pl-1" role="group" aria-label="Colour">
        {SKETCH_COLOURS.map((entry) => (
          <button key={entry.key} type="button" aria-label={entry.label} aria-pressed={choice.colour === entry.value} title={entry.label} className={swatch(choice.colour === entry.value)} style={{ background: entry.value }} onClick={() => onChange({ colour: entry.value })} />
        ))}
        <label className="flex shrink-0 items-center gap-1 text-xs font-bold">
          <span className="sr-only sm:not-sr-only">Any colour</span>
          <input type="color" aria-label="Choose any colour" value={/^#[0-9a-f]{6}$/i.test(choice.colour) ? choice.colour : '#111827'} className="size-9 shrink-0 cursor-pointer rounded border border-border bg-transparent p-0" onChange={(event) => onChange({ colour: event.target.value })} />
        </label>
        {recent.map((value) => (
          <button key={value} type="button" aria-label={`Recent colour ${value}`} aria-pressed={choice.colour === value} className={swatch(choice.colour === value)} style={{ background: value }} onClick={() => onChange({ colour: value })} />
        ))}
      </div>
    </div>
  );
}
