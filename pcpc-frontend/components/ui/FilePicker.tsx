'use client';

import { useId, useRef, useState } from 'react';

import { Icon } from '@/components/ui/Icon';
import { FILE_ACCEPT_ATTRIBUTE, fileProblem } from '@/lib/files';
import { describeSize } from '@/lib/image';

interface Props {
  label: string;
  file: File | null;
  onChange: (file: File | null) => void;
  required?: boolean;
  hint?: string;
}

/** Pick a document from the device: PDF, Word, Excel, text or an image. */
export function FilePicker({ label, file, onChange, required, hint }: Props) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [problem, setProblem] = useState<string | null>(null);

  function pick(files: FileList | null) {
    const chosen = files?.[0];
    if (!chosen) return;
    const issue = fileProblem(chosen);
    setProblem(issue);
    if (!issue) onChange(chosen);
  }

  return (
    <div>
      <label id={`${id}-label`} className="pcpc-eyebrow mb-1 block">
        {label}
        {required ? ' *' : ''}
      </label>
      <input ref={input} type="file" accept={FILE_ACCEPT_ATTRIBUTE} className="sr-only" tabIndex={-1} aria-labelledby={`${id}-label`} onChange={(e) => { pick(e.target.files); e.target.value = ''; }} />
      {file ? (
        <div className="flex items-center gap-3 rounded-md border border-border bg-surface p-2">
          <Icon name="file" className="size-6 shrink-0 text-muted-foreground" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-bold">{file.name}</p>
            <p className="text-2xs text-muted-foreground">{describeSize(file.size)}</p>
          </div>
          <button type="button" onClick={() => onChange(null)} aria-label="Remove file" className="flex size-11 items-center justify-center rounded-md hover:bg-accent">
            <Icon name="close" />
          </button>
        </div>
      ) : (
        <button type="button" className="pcpc-btn pcpc-btn-secondary min-h-11 w-full text-xs" onClick={() => input.current?.click()}>
          <Icon name="plus" className="size-4" />
          Choose file
        </button>
      )}
      {problem && <p role="alert" className="mt-1.5 text-xs font-semibold text-danger">{problem}</p>}
      {hint && !problem && <p className="mt-1.5 text-2xs text-muted-foreground">{hint}</p>}
    </div>
  );
}
