'use client';

import { useEffect, useId, useMemo, useRef, useState } from 'react';

import { Icon } from '@/components/ui/Icon';
import { describeSize, photoProblem } from '@/lib/image';
import { getCaption, MAX_CAPTION_LENGTH, setCaption } from '@/lib/photo-caption';
import { MAX_FILES_AT_ONCE } from '@/lib/upload-queue';

interface Props {
  label: string;
  files: File[];
  onChange: (files: File[]) => void;
  required?: boolean;
  hint?: string;
  max?: number;
}

function PhotoRow({ file, onRemove }: { file: File; onRemove: () => void }) {
  const preview = useMemo(() => URL.createObjectURL(file), [file]);
  const [text, setText] = useState(() => getCaption(file) ?? '');
  useEffect(() => () => URL.revokeObjectURL(preview), [preview]);
  return (
    <li className="flex items-start gap-3 rounded-md border border-border bg-surface p-2">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={preview} alt="Selected photo preview" className="size-14 shrink-0 rounded object-cover" />
      <div className="min-w-0 flex-1">
        <p className="truncate text-xs font-bold">{file.name}</p>
        <p className="text-2xs text-muted-foreground">{describeSize(file.size)}</p>
        <input
          type="text"
          value={text}
          maxLength={MAX_CAPTION_LENGTH}
          aria-label={`Tagline for ${file.name}`}
          placeholder="Tagline (optional), e.g. Honeycombing at column C4"
          onChange={(event) => { setText(event.target.value); setCaption(file, event.target.value); }}
          className="pcpc-input mt-1 h-9 text-xs"
        />
      </div>
      <button type="button" onClick={onRemove} aria-label={`Remove ${file.name}`} className="flex size-11 items-center justify-center rounded-md hover:bg-accent">
        <Icon name="close" />
      </button>
    </li>
  );
}

/**
 * Take photos with the camera, or pick several from the gallery. Replaces the "paste an image URL" boxes of the prototype. Two buttons
 * because phones differ: a camera-only input cannot choose an existing photo, and a gallery-only one makes people leave the app to take
 * it. Each tap on "Take photo" adds one more, so a run of shots can be taken one after another.
 */
export function PhotoField({ label, files, onChange, required, hint, max = MAX_FILES_AT_ONCE }: Props) {
  const id = useId();
  const cameraRef = useRef<HTMLInputElement>(null);
  const galleryRef = useRef<HTMLInputElement>(null);
  const [problem, setProblem] = useState<string | null>(null);

  function pick(list: FileList | null) {
    const chosen = Array.from(list ?? []);
    if (chosen.length === 0) return;
    const valid: File[] = [];
    let issue: string | null = null;
    for (const file of chosen) {
      const found = photoProblem(file);
      if (found) issue ??= found;
      else valid.push(file);
    }
    const room = Math.max(0, max - files.length);
    if (valid.length > room) issue ??= `Up to ${max} photos at a time. The first ${room} were added.`;
    setProblem(issue);
    if (valid.length > 0 && room > 0) onChange([...files, ...valid.slice(0, room)]);
  }

  const button = 'pcpc-btn pcpc-btn-secondary min-h-11 flex-1 text-xs';
  const full = files.length >= max;
  return (
    <div>
      <label id={`${id}-label`} className="pcpc-eyebrow mb-1 block">
        {label}
        {required ? ' *' : ''}
      </label>
      <input ref={cameraRef} type="file" accept="image/*" capture="environment" className="sr-only" tabIndex={-1} aria-labelledby={`${id}-label`} onChange={(e) => { pick(e.target.files); e.target.value = ''; }} />
      <input ref={galleryRef} type="file" multiple accept="image/jpeg,image/png,image/webp,image/heic" className="sr-only" tabIndex={-1} aria-labelledby={`${id}-label`} onChange={(e) => { pick(e.target.files); e.target.value = ''; }} />

      {files.length > 0 && (
        <ul className="mb-2 space-y-2" aria-label="Selected photos">
          {files.map((file, position) => (
            <PhotoRow key={`${file.name}-${file.size}-${file.lastModified}-${position}`} file={file} onRemove={() => onChange(files.filter((_, index) => index !== position))} />
          ))}
        </ul>
      )}
      <div className="flex gap-2">
        <button type="button" className={button} disabled={full} onClick={() => cameraRef.current?.click()}>
          <Icon name="camera" className="size-4" />
          {files.length > 0 ? 'Take another' : 'Take photo'}
        </button>
        <button type="button" className={button} disabled={full} onClick={() => galleryRef.current?.click()}>
          <Icon name="plus" className="size-4" />
          Choose photos
        </button>
      </div>
      {problem && <p role="alert" className="mt-1.5 text-xs font-semibold text-danger">{problem}</p>}
      {hint && !problem && <p className="mt-1.5 text-2xs text-muted-foreground">{hint}</p>}
    </div>
  );
}
