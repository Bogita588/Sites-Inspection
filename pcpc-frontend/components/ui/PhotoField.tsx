'use client';

import { useEffect, useId, useMemo, useRef, useState } from 'react';

import { Icon } from '@/components/ui/Icon';
import { describeSize, photoProblem } from '@/lib/image';

interface Props {
  label: string;
  file: File | null;
  onChange: (file: File | null) => void;
  required?: boolean;
  hint?: string;
}

/**
 * Take a photo with the camera, or pick one from the gallery. Replaces the "paste an image URL"
 * boxes of the prototype. Two buttons because phones differ: a camera-only input cannot choose
 * an existing photo, and a gallery-only one makes people leave the app to take it.
 */
export function PhotoField({ label, file, onChange, required, hint }: Props) {
  const id = useId();
  const cameraRef = useRef<HTMLInputElement>(null);
  const galleryRef = useRef<HTMLInputElement>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const preview = useMemo(() => (file ? URL.createObjectURL(file) : null), [file]);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  function pick(files: FileList | null) {
    const chosen = files?.[0];
    if (!chosen) return;
    const issue = photoProblem(chosen);
    setProblem(issue);
    if (!issue) onChange(chosen);
  }

  const button = 'pcpc-btn pcpc-btn-secondary min-h-11 flex-1 text-xs';
  return (
    <div>
      <label id={`${id}-label`} className="pcpc-eyebrow mb-1 block">
        {label}
        {required ? ' *' : ''}
      </label>
      <input ref={cameraRef} type="file" accept="image/*" capture="environment" className="sr-only" tabIndex={-1} aria-labelledby={`${id}-label`} onChange={(e) => { pick(e.target.files); e.target.value = ''; }} />
      <input ref={galleryRef} type="file" accept="image/jpeg,image/png,image/webp,image/heic" className="sr-only" tabIndex={-1} aria-labelledby={`${id}-label`} onChange={(e) => { pick(e.target.files); e.target.value = ''; }} />

      {file && preview ? (
        <div className="flex items-center gap-3 rounded-md border border-border bg-surface p-2">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={preview} alt="Selected photo preview" className="size-16 shrink-0 rounded object-cover" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-bold">{file.name}</p>
            <p className="text-2xs text-muted-foreground">{describeSize(file.size)}</p>
          </div>
          <button type="button" onClick={() => onChange(null)} aria-label="Remove photo" className="flex size-11 items-center justify-center rounded-md hover:bg-accent">
            <Icon name="close" />
          </button>
        </div>
      ) : (
        <div className="flex gap-2">
          <button type="button" className={button} onClick={() => cameraRef.current?.click()}>
            <Icon name="camera" className="size-4" />
            Take photo
          </button>
          <button type="button" className={button} onClick={() => galleryRef.current?.click()}>
            <Icon name="plus" className="size-4" />
            Choose photo
          </button>
        </div>
      )}
      {problem && <p role="alert" className="mt-1.5 text-xs font-semibold text-danger">{problem}</p>}
      {hint && !problem && <p className="mt-1.5 text-2xs text-muted-foreground">{hint}</p>}
    </div>
  );
}
