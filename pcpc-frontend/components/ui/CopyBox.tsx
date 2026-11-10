'use client';

import { useId, useRef, useState } from 'react';

import { Icon } from '@/components/ui/Icon';

/**
 * Shows a link or code and a Copy button. Falls back to selecting the text, which always works
 * (clipboard access can be refused on some phones and on plain-HTTP addresses).
 */
export function CopyBox({ label, value }: { label: string; value: string }) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      input.current?.focus();
      input.current?.select();
    }
  }

  return (
    <div>
      <label htmlFor={id} className="pcpc-eyebrow mb-1 block">{label}</label>
      <div className="flex gap-2">
        <input id={id} ref={input} readOnly value={value} onFocus={(e) => e.currentTarget.select()} className="pcpc-input min-w-0 flex-1 font-mono text-xs" />
        <button type="button" onClick={() => void copy()} className="pcpc-btn pcpc-btn-secondary shrink-0 text-xs">
          <Icon name={copied ? 'check' : 'file'} className="size-4" />
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
    </div>
  );
}
