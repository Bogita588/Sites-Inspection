'use client';

/** An on/off switch with a label for screen readers. */
export function Switch({ on, label, disabled, onChange }: { on: boolean; label: string; disabled?: boolean; onChange: (next: boolean) => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!on)}
      className={`relative inline-flex h-7 min-h-11 w-12 shrink-0 items-center rounded-full border border-border transition-colors disabled:opacity-60 ${on ? 'bg-primary' : 'bg-muted'}`}
    >
      <span className={`absolute left-1 size-5 rounded-full bg-white shadow transition-transform ${on ? 'translate-x-5' : ''}`} />
    </button>
  );
}
