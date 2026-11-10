import type { ReactNode } from 'react';

/** A label wrapped around its control, so they are always connected (clicking the label focuses the field). */
export function Field({ label, required, hint, children }: { label: string; required?: boolean; hint?: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="pcpc-eyebrow mb-1 block">
        {label}
        {required ? ' *' : ''}
      </span>
      {children}
      {hint && <span className="mt-1 block text-2xs text-muted-foreground">{hint}</span>}
    </label>
  );
}
