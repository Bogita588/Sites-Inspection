'use client';

import { useEffect, useId, useMemo, useRef, useState } from 'react';

import { Icon } from '@/components/ui/Icon';
import { SketchPad } from '@/components/ui/SketchPad';
import { describeSize } from '@/lib/image';
import { getCaption, MAX_CAPTION_LENGTH, setCaption } from '@/lib/photo-caption';
import { MAX_SKETCHES } from '@/lib/sketch';

interface Props {
  label?: string;
  files: File[];
  onChange: (files: File[]) => void;
  hint?: string;
}

function SketchRow({ file, onRemove }: { file: File; onRemove: () => void }) {
  const preview = useMemo(() => URL.createObjectURL(file), [file]);
  const [text, setText] = useState(() => getCaption(file) ?? '');
  useEffect(() => () => URL.revokeObjectURL(preview), [preview]);
  return (
    <li className="flex items-start gap-3 rounded-md border border-border bg-surface p-2">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={preview} alt={`Preview of ${file.name}`} className="h-14 w-20 shrink-0 rounded border border-border bg-white object-contain" />
      <div className="min-w-0 flex-1">
        <p className="truncate text-xs font-bold">{file.name}</p>
        <p className="text-xs text-muted-foreground">{describeSize(file.size)}</p>
        <input
          type="text"
          value={text}
          maxLength={MAX_CAPTION_LENGTH}
          aria-label={`Tagline for ${file.name}`}
          placeholder="Tagline (optional), e.g. Section through the lintel"
          onChange={(event) => { setText(event.target.value); setCaption(file, event.target.value); }}
          className="pcpc-input mt-1 h-11 text-xs"
        />
      </div>
      <button type="button" onClick={onRemove} aria-label={`Remove ${file.name}`} className="flex size-11 items-center justify-center rounded-md hover:bg-accent">
        <Icon name="close" />
      </button>
    </li>
  );
}

/**
 * Sketches to go with a record. One button opens the sketch board, where a blank sheet or a photo is added (or neither) and drawn over.
 * Each sketch is saved as a PNG file and goes up with the record like any photo.
 */
export function SketchField({ label = 'Sketches (optional)', files, onChange, hint }: Props) {
  const id = useId();
  const made = useRef(0);
  const [pad, setPad] = useState<{ position: number; photo?: File } | null>(null);
  const markupInput = useRef<HTMLInputElement>(null);
  const full = files.length >= MAX_SKETCHES;

  function open() {
    made.current += 1;
    setPad({ position: made.current });
  }

  return (
    <div>
      <span id={`${id}-label`} className="pcpc-eyebrow mb-1 block">{label}</span>
      <button type="button" className="pcpc-btn pcpc-btn-secondary min-h-11 w-full text-xs disabled:opacity-50" disabled={full} onClick={open}>
        <Icon name="plus" className="size-4" />
        Sketch or mark up a photo
      </button>
      <input ref={markupInput} type="file" accept="image/*" className="sr-only" tabIndex={-1} aria-label="Choose a photo to sketch on" onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ''; if (file) { made.current += 1; setPad({ position: made.current, photo: file }); } }} />
      <button type="button" className="pcpc-btn pcpc-btn-secondary mt-2 min-h-11 w-full text-xs disabled:opacity-50" disabled={full} onClick={() => markupInput.current?.click()}>
        <Icon name="plus" className="size-4" />
        Sketch on a photo
      </button>
      {hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
      {full && <p className="mt-1 text-xs text-muted-foreground">That is the most sketches one record takes ({MAX_SKETCHES}).</p>}
      {files.length > 0 && (
        <ul className="mt-2 space-y-1" aria-label="Sketches to attach">
          {files.map((file, index) => <SketchRow key={`${file.name}-${index}`} file={file} onRemove={() => onChange(files.filter((_, position) => position !== index))} />)}
        </ul>
      )}
      {pad && (
        <SketchPad
          position={pad.position}
          {...(pad.photo ? { initialPhoto: pad.photo } : {})}
          onCancel={() => setPad(null)}
          onDone={(file) => {
            setCaption(file, 'Sketch');
            onChange([...files, file]);
            setPad(null);
          }}
        />
      )}
    </div>
  );
}
