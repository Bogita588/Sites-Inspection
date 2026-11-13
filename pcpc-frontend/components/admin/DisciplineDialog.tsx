'use client';

import { useState } from 'react';

import { Field } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Modal';
import type { ApiDiscipline } from '@/types/api';

export interface DisciplineValues {
  name: string;
  shortCode: string;
  mayBePm: boolean;
}

/**
 * Adds a discipline, or edits one. A discipline is never deleted (records point at it): it is made inactive from the list, and then
 * no longer offered. A short code is for labels and filters; "may be a project manager" is about who can lead a project.
 */
export function DisciplineDialog({ discipline, onConfirm, onClose }: { discipline?: ApiDiscipline; onConfirm: (values: DisciplineValues) => Promise<void>; onClose: () => void }) {
  const [name, setName] = useState(discipline?.name ?? '');
  const [code, setCode] = useState(discipline?.shortCode ?? '');
  const [mayBePm, setMayBePm] = useState(discipline?.mayBePm ?? true);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (saving) return;
    if (name.trim().length < 2) return setProblem('Give the discipline a name.');
    if (code.trim() && !/^[A-Za-z0-9_]{1,12}$/.test(code.trim())) return setProblem('The short code is letters and numbers only, up to 12.');
    setProblem(null);
    setSaving(true);
    try {
      await onConfirm({ name: name.trim(), shortCode: code.trim().toUpperCase(), mayBePm });
      onClose();
    } catch {
      // The reason was shown. The dialog stays open with what was typed.
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal title={discipline ? `Edit ${discipline.name}` : 'Add a discipline'} onClose={onClose}>
      <form noValidate onSubmit={submit} className="space-y-4">
        <Field label="Name" required>
          <input className="pcpc-input" maxLength={80} value={name} onChange={(event) => setName(event.target.value)} />
        </Field>
        <Field label="Short code" hint="For labels and filters, for example ARCH.">
          <input className="pcpc-input" maxLength={12} value={code} onChange={(event) => setCode(event.target.value)} />
        </Field>
        <label className="flex min-h-11 items-center gap-2 text-sm">
          <input type="checkbox" className="size-4" checked={mayBePm} onChange={(event) => setMayBePm(event.target.checked)} />
          Someone of this discipline may be a project manager
        </label>
        {problem && <p role="alert" className="text-xs text-danger">{problem}</p>}
        <div className="flex justify-end gap-2 border-t border-border pt-4">
          <button type="button" onClick={onClose} className="pcpc-btn pcpc-btn-secondary min-h-11">Cancel</button>
          <button type="submit" disabled={saving} className="pcpc-btn pcpc-btn-primary min-h-11 disabled:opacity-60">{saving ? 'Saving\u2026' : discipline ? 'Save' : 'Add discipline'}</button>
        </div>
      </form>
    </Modal>
  );
}
