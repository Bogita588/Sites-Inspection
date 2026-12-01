'use client';

import { useId, useState } from 'react';

import { linkErrorMessage } from '@/lib/email-links';
import { FILE_ACCEPT_ATTRIBUTE, fileProblem } from '@/lib/files';

/**
 * "Add photos or documents" for a guest page: one or several files, each checked on the device first (type and size), then sent to the
 * system. It says what was sent, and why a file was not. The parent decides where the files go and does the sending.
 */
export function FileAdder({ label = 'Add photos or documents', hint, disabled, onFile }: { label?: string; hint?: string; disabled: boolean; onFile: (file: File) => Promise<void> }) {
  const id = useId();
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState<string[]>([]);
  const [problems, setProblems] = useState<string[]>([]);

  async function pick(files: FileList | null): Promise<void> {
    if (!files || files.length === 0) return;
    setBusy(true);
    setProblems([]);
    try {
      for (const file of Array.from(files)) {
        const reason = fileProblem(file);
        if (reason) {
          setProblems((previous) => [...previous, `${file.name}: ${reason}`]);
          continue;
        }
        try {
          await onFile(file);
          setSent((previous) => [...previous, file.name]);
        } catch (error) {
          setProblems((previous) => [...previous, `${file.name}: ${linkErrorMessage(error)}`]);
        }
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-2">
      <label htmlFor={id} className={`pcpc-btn pcpc-btn-secondary cursor-pointer ${disabled || busy ? 'pointer-events-none opacity-60' : ''}`}>
        {busy ? 'Sending…' : label}
      </label>
      <input
        id={id}
        type="file"
        multiple
        accept={FILE_ACCEPT_ATTRIBUTE}
        className="sr-only"
        disabled={disabled || busy}
        onChange={(event) => {
          const files = event.target.files;
          void pick(files).finally(() => {
            event.target.value = '';
          });
        }}
      />
      {hint && <p className="text-sm text-muted-foreground">{hint}</p>}
      {sent.length > 0 && <p role="status" className="text-sm font-semibold text-success">{`Sent: ${sent.join(', ')}`}</p>}
      {problems.map((problem) => (
        <p key={problem} role="alert" className="text-sm font-semibold text-danger">{problem}</p>
      ))}
    </div>
  );
}
