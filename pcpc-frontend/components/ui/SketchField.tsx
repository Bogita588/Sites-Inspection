'use client';

import { useEffect, useId, useMemo, useRef, useState } from 'react';

import { Icon } from '@/components/ui/Icon';
import { SketchPad } from '@/components/ui/SketchPad';
import { describeSize, photoProblem } from '@/lib/image';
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
 * Sketches to go with a record. "Draw a sketch" opens a blank sheet; "Sketch on a photo" asks for a photo first (the camera or the gallery,
 * the phone offers both) and opens it to draw on. Each sketch is saved as a PNG file and goes up with the record like any photo.
 */
export function SketchField({ label = 'Sketches (optional)', files, onChange, hint }: Props) {
  const id = useId();
  const picker = useRef<HTMLInputElement>(null);
  const made = useRef(0);
  const [pad, setPad] = useState<{ background: File | null; position: number } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const full = files.length >= MAX_SKETCHES;

  function open(background: File | null) {
    made.current += 1;
    setPad({ background, position: made.current });
  }

  function chosen(list: FileList | null) {
    const file = list?.[0];
    if (!file) return;
    const issue = photoProblem(file);
    if (issue) return setProblem(issue);
    setProblem(null);
    open(file);
  }

  const button = 'pcpc-btn pcpc-btn-secondary min-h-11 flex-1 text-xs disabled:opacity-50';
  return (
    <div>
      <span id={`${id}-label`} className="pcpc-eyebrow mb-1 block">{label}</span>
      <input ref={picker} type="file" accept="image/*" className="sr-only" tabIndex={-1} aria-labelledby={`${id}-label`} data-testid="sketch-photo"
        onChange={(event) => { chosen(event.target.files); event.target.value = ''; }} />
      <div className="flex gap-2">
        <button type="button" className={button} disabled={full} onClick={() => open(null)}>
          <Icon name="plus" className="size-4" />
          Draw a sketch
        </button>
        <button type="button" className={button} disabled={full} onClick={() => picker.current?.click()}>
          <Icon name="camera" className="size-4" />
          Sketch on a photo
        </button>
      </div>
      {hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
      {full && <p className="mt-1 text-xs text-muted-foreground">That is the most sketches one record takes ({MAX_SKETCHES}).</p>}
      {problem && <p role="alert" className="mt-1 text-xs text-danger">{problem}</p>}
      {files.length > 0 && (
        <ul className="mt-2 space-y-1" aria-label="Sketches to attach">
          {files.map((file, index) => <SketchRow key={`${file.name}-${index}`} file={file} onRemove={() => onChange(files.filter((_, position) => position !== index))} />)}
        </ul>
      )}
      {pad && (
        <SketchPad
          background={pad.background}
          position={pad.position}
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
