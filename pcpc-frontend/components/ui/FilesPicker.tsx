'use client';

import { useId, useRef, useState } from 'react';

import { Icon } from '@/components/ui/Icon';
import { FILE_ACCEPT_ATTRIBUTE, fileProblem } from '@/lib/files';
import { describeSize } from '@/lib/image';
import { MAX_FILES_AT_ONCE } from '@/lib/upload-queue';

interface Props {
  label: string;
  files: File[];
  onChange: (files: File[]) => void;
  required?: boolean;
  hint?: string;
  max?: number;
}

/** Pick one or several documents from the device: PDF, Word, Excel, text or an image. */
export function FilesPicker({ label, files, onChange, required, hint, max = MAX_FILES_AT_ONCE }: Props) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [problem, setProblem] = useState<string | null>(null);

  function pick(list: FileList | null) {
    const chosen = Array.from(list ?? []);
    if (chosen.length === 0) return;
    const valid: File[] = [];
    let issue: string | null = null;
    for (const file of chosen) {
      const found = fileProblem(file);
      if (found) issue ??= `${file.name}: ${found}`;
      else valid.push(file);
    }
    const room = Math.max(0, max - files.length);
    if (valid.length > room) issue ??= `Up to ${max} files at a time. The first ${room} were added.`;
    setProblem(issue);
    if (valid.length > 0 && room > 0) onChange([...files, ...valid.slice(0, room)]);
  }

  return (
    <div>
      <label id={`${id}-label`} className="pcpc-eyebrow mb-1 block">
        {label}
        {required ? ' *' : ''}
      </label>
      <input ref={input} type="file" multiple accept={FILE_ACCEPT_ATTRIBUTE} className="sr-only" tabIndex={-1} aria-labelledby={`${id}-label`} onChange={(e) => { pick(e.target.files); e.target.value = ''; }} />
      {files.length > 0 && (
        <ul className="mb-2 space-y-2" aria-label="Selected files">
          {files.map((file, position) => (
            <li key={`${file.name}-${file.size}-${file.lastModified}-${position}`} className="flex items-center gap-3 rounded-md border border-border bg-surface p-2">
              <Icon name="file" className="size-6 shrink-0 text-muted-foreground" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-bold">{file.name}</p>
                <p className="text-2xs text-muted-foreground">{describeSize(file.size)}</p>
              </div>
              <button type="button" onClick={() => onChange(files.filter((_, index) => index !== position))} aria-label={`Remove ${file.name}`} className="flex size-11 items-center justify-center rounded-md hover:bg-accent">
                <Icon name="close" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <button type="button" className="pcpc-btn pcpc-btn-secondary min-h-11 w-full text-xs" disabled={files.length >= max} onClick={() => input.current?.click()}>
        <Icon name="plus" className="size-4" />
        {files.length > 0 ? 'Add more files' : 'Choose files'}
      </button>
      {problem && <p role="alert" className="mt-1.5 text-xs font-semibold text-danger">{problem}</p>}
      {hint && !problem && <p className="mt-1.5 text-2xs text-muted-foreground">{hint}</p>}
    </div>
  );
}
