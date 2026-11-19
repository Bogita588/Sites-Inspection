'use client';

import { cloneElement, isValidElement, useId, type ReactElement, type ReactNode } from 'react';

import { PasswordInput } from '@/components/ui/PasswordInput';

const NATIVE = new Set(['input', 'select', 'textarea']);

/**
 * A label, its control, its hint and its error, all connected for screen readers. For a plain input, select, textarea or password box
 * the label points at the control, the hint and the error are read after it, a required field is announced as required, and a field with
 * an error is marked invalid. Anything else (a group of controls) is wrapped in the label as before.
 */
export function Field({ label, required, hint, error, children }: { label: string; required?: boolean; hint?: string; error?: string | null; children: ReactNode }) {
  const id = useId();
  const title = (
    <span className="pcpc-eyebrow mb-1 block">
      {label}
      {required && (
        <>
          <span aria-hidden="true"> *</span>
          <span className="sr-only"> (required)</span>
        </>
      )}
    </span>
  );
  const errorLine = error ? <span id={`${id}-error`} role="alert" className="mt-1 block text-sm font-semibold text-danger">{error}</span> : null;
  const hintLine = hint ? <span id={`${id}-hint`} className="mt-1 block text-sm text-muted-foreground">{hint}</span> : null;

  const child = Array.isArray(children) ? null : children;
  const control = isValidElement(child) && (typeof child.type === 'string' ? NATIVE.has(child.type) : child.type === PasswordInput) ? (child as ReactElement<Record<string, unknown>>) : null;
  if (!control) {
    return (
      <label className="block">
        {title}
        {children}
        {hintLine}
        {errorLine}
      </label>
    );
  }

  const controlId = typeof control.props.id === 'string' ? control.props.id : id;
  const describedBy = [hint ? `${id}-hint` : null, error ? `${id}-error` : null, typeof control.props['aria-describedby'] === 'string' ? control.props['aria-describedby'] : null].filter(Boolean).join(' ');
  return (
    <div className="block">
      <label htmlFor={controlId} className="block">{title}</label>
      {cloneElement(control, {
        id: controlId,
        ...(describedBy ? { 'aria-describedby': describedBy } : {}),
        ...(error ? { 'aria-invalid': true } : {}),
        ...(required ? { 'aria-required': true } : {}),
      })}
      {hintLine}
      {errorLine}
    </div>
  );
}
