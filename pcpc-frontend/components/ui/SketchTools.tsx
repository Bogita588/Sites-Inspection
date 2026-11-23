'use client';

import { BRUSH_SIZE, ERASER_SIZES, ITEM_LABEL, SKETCH_BRUSHES, SKETCH_COLOURS, brushOf, type EraserSizeKey, type ItemKind, type SketchBrushKey, type SketchTool } from '@/lib/sketch';

export const toggle = (active: boolean) => `pcpc-btn min-h-11 text-xs ${active ? 'pcpc-btn-primary font-bold' : 'pcpc-btn-secondary'}`;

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
      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Eraser size">
        {ERASER_SIZES.map((entry) => (
          <button key={entry.key} type="button" aria-pressed={choice.eraser === entry.key} className={toggle(choice.eraser === entry.key)} onClick={() => onChange({ eraser: entry.key })}>
            {entry.label}
          </button>
        ))}
        <span className="text-xs text-muted-foreground">Rubs out your drawing only. Photos and sheets stay.</span>
      </div>
    );
  }
  if (choice.tool === 'select') {
    if (cropping) {
      return (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="text-muted-foreground">Drag the edges or corners of the frame inward. What is dimmed is cut away.</span>
          <button type="button" className="pcpc-btn pcpc-btn-primary min-h-11 text-xs" onClick={onApplyCrop}>Apply crop</button>
          <button type="button" className="pcpc-btn pcpc-btn-secondary min-h-11 text-xs" onClick={onCancelCrop}>Cancel crop</button>
        </div>
      );
    }
    return (
      <div className="flex flex-wrap items-center gap-2 text-xs">
        {selected ? (
          <>
            <span className="font-bold">{selected.kind === 'photo' ? 'Photo' : selected.kind === 'pdf' ? 'PDF page' : 'Sheet'} chosen.</span>
            <span className="text-muted-foreground">{selected.locked ? 'It is fixed, because you have drawn since adding it. Undo the drawing to move it.' : 'Drag it to move it, or drag its corner to resize it.'}</span>
            <button type="button" className="pcpc-btn pcpc-btn-secondary min-h-11 text-xs" disabled={selected.locked} onClick={onCrop}>Crop</button>
            <button type="button" className="pcpc-btn pcpc-btn-secondary min-h-11 text-xs" disabled={selected.locked} onClick={onRemove}>
              Remove {ITEM_LABEL[selected.kind]}
            </button>
          </>
        ) : (
          <span className="text-muted-foreground">Tap a sheet, photo or PDF page to move, resize or crop it. Drag the empty board to look around.</span>
        )}
      </div>
    );
  }
  if (choice.tool === 'hand') return <p className="text-xs text-muted-foreground">Drag to look around the board. Pinch, or use + and −, to zoom.</p>;

  const brush = brushOf(choice.brush);
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2" role="group" aria-label="Brush">
        {SKETCH_BRUSHES.map((entry) => (
          <button key={entry.key} type="button" aria-pressed={choice.brush === entry.key} className={toggle(choice.brush === entry.key)} onClick={() => onChange({ brush: entry.key })}>
            {entry.label}
          </button>
        ))}
      </div>
      <label className="flex items-center gap-3 text-xs">
        <span className="font-bold">Size</span>
        <input type="range" min={BRUSH_SIZE.min} max={BRUSH_SIZE.max} value={choice.size} aria-label="Brush size" className="min-h-11 flex-1" onChange={(event) => onChange({ size: Number(event.target.value) })} />
        <span aria-hidden="true" className="flex size-10 items-center justify-center">
          <span className="rounded-full" style={{ width: Math.min(40, Math.max(3, choice.size * brush.scale)), height: Math.min(40, Math.max(3, choice.size * brush.scale)), background: choice.colour, opacity: brush.alpha, border: '1px solid rgba(0,0,0,.25)' }} />
        </span>
      </label>
      <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Colour">
        {SKETCH_COLOURS.map((entry) => (
          <button
            key={entry.key}
            type="button"
            aria-label={entry.label}
            aria-pressed={choice.colour === entry.value}
            title={entry.label}
            className={`size-11 rounded-full border-2 ${choice.colour === entry.value ? 'border-primary ring-2 ring-primary/40' : 'border-border'}`}
            style={{ background: entry.value }}
            onClick={() => onChange({ colour: entry.value })}
          />
        ))}
        <label className="flex min-h-11 items-center gap-2 pl-1 text-xs font-bold">
          Any colour
          <input type="color" aria-label="Choose any colour" value={/^#[0-9a-f]{6}$/i.test(choice.colour) ? choice.colour : '#111827'} className="size-11 cursor-pointer rounded border border-border bg-transparent p-0" onChange={(event) => onChange({ colour: event.target.value })} />
        </label>
        {recent.map((value) => (
          <button key={value} type="button" aria-label={`Recent colour ${value}`} aria-pressed={choice.colour === value} className={`size-11 rounded-full border-2 ${choice.colour === value ? 'border-primary ring-2 ring-primary/40' : 'border-border'}`} style={{ background: value }} onClick={() => onChange({ colour: value })} />
        ))}
      </div>
    </div>
  );
}
