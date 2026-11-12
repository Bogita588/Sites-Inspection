'use client';

import { useId, useRef, useState } from 'react';

import { Icon } from '@/components/ui/Icon';
import { EVIDENCE_ACCEPT_ATTRIBUTE, evidenceProblem, isVideo } from '@/lib/files';
import { describeSize } from '@/lib/image';

interface Props {
  label?: string;
  files: File[];
  onChange: (files: File[]) => void;
  hint?: string;
}

/**
 * Photos, short videos and PDFs to go with an entry. The camera opens straight from the first button on a phone; the second
 * chooses from the gallery or the files. Several can be added, and each can be taken off again before saving.
 */
export function EvidencePicker({ label = 'Photos, video or PDF', files, onChange, hint }: Props) {
  const id = useId();
  const camera = useRef<HTMLInputElement>(null);
  const gallery = useRef<HTMLInputElement>(null);
  const [problem, setProblem] = useState<string | null>(null);

  function add(list: FileList | null) {
    if (!list || list.length === 0) return;
    const accepted: File[] = [];
    let firstProblem: string | null = null;
    for (const file of Array.from(list)) {
      const issue = evidenceProblem(file);
      if (issue) firstProblem ??= `${file.name}: ${issue}`;
      else accepted.push(file);
    }
    setProblem(firstProblem);
    if (accepted.length > 0) onChange([...files, ...accepted]);
  }

  const button = 'pcpc-btn pcpc-btn-secondary min-h-11 flex-1 text-xs';
  return (
    <div>
      <span id={`${id}-label`} className="pcpc-eyebrow mb-1 block">{label}</span>
      <input ref={camera} type="file" accept="image/*" capture="environment" className="sr-only" tabIndex={-1} aria-labelledby={`${id}-label`} data-testid="evidence-camera"
        onChange={(event) => { add(event.target.files); event.target.value = ''; }} />
      <input ref={gallery} type="file" accept={EVIDENCE_ACCEPT_ATTRIBUTE} multiple className="sr-only" tabIndex={-1} aria-labelledby={`${id}-label`} data-testid="evidence-files"
        onChange={(event) => { add(event.target.files); event.target.value = ''; }} />
      <div className="flex gap-2">
        <button type="button" className={button} onClick={() => camera.current?.click()}>
          <Icon name="camera" className="size-4" />
          Take photo
        </button>
        <button type="button" className={button} onClick={() => gallery.current?.click()}>
          <Icon name="plus" className="size-4" />
          Add files
        </button>
      </div>
      {hint && <p className="mt-1 text-2xs text-muted-foreground">{hint}</p>}
      {problem && <p role="alert" className="mt-1 text-2xs text-danger">{problem}</p>}
      {files.length > 0 && (
        <ul className="mt-2 space-y-1" aria-label="Files to attach">
          {files.map((file, index) => (
            <li key={`${file.name}-${index}`} className="flex items-center gap-2 rounded-md border border-border bg-surface px-2 py-1.5">
              <Icon name={isVideo(file) ? 'clock' : file.type === 'application/pdf' ? 'file' : 'camera'} className="size-4 shrink-0 text-muted-foreground" />
              <span className="min-w-0 flex-1 truncate text-xs">{file.name}</span>
              <span className="shrink-0 text-2xs text-muted-foreground">{describeSize(file.size)}</span>
              <button type="button" className="flex size-8 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-card" aria-label={`Remove ${file.name}`}
                onClick={() => onChange(files.filter((_, position) => position !== index))}>
                <Icon name="close" className="size-4" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
