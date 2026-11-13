'use client';

import { useState } from 'react';

import { Field } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Modal';
import { pageLabel } from '@/lib/paper';
import type { ApiAttachment } from '@/types/api';

export interface PageChanges {
  simPageNumber?: number | null;
  signatoryName?: string | null;
  signatoryOrganisation?: string | null;
  signatoryRole?: string | null;
  signedOn?: string | null;
}

/**
 * Corrects a filed page of the paper manual: its number, and who signed it, as written on the page. Everything is optional. Only what
 * changed is sent, and a detail that is emptied is cleared.
 */
export function PageDetailsDialog({ page, onConfirm, onClose }: { page: ApiAttachment; onConfirm: (changes: PageChanges) => Promise<void>; onClose: () => void }) {
  const [number, setNumber] = useState(page.simPageNumber ? String(page.simPageNumber) : '');
  const [name, setName] = useState(page.signatoryName ?? '');
  const [organisation, setOrganisation] = useState(page.signatoryOrganisation ?? '');
  const [role, setRole] = useState(page.signatoryRole ?? '');
  const [signedOn, setSignedOn] = useState(page.signedOn ?? '');
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (saving) return;
    const changes: PageChanges = {};
    const numeric = number.trim() ? Number(number) : null;
    if (numeric !== null && (!Number.isInteger(numeric) || numeric < 1 || numeric > 9999)) return setProblem('Give the page a number from 1 to 9999.');
    if (numeric !== (page.simPageNumber ?? null)) changes.simPageNumber = numeric;
    const text = (value: string) => (value.trim() ? value.trim() : null);
    if (text(name) !== (page.signatoryName ?? null)) changes.signatoryName = text(name);
    if (text(organisation) !== (page.signatoryOrganisation ?? null)) changes.signatoryOrganisation = text(organisation);
    if (text(role) !== (page.signatoryRole ?? null)) changes.signatoryRole = text(role);
    if ((signedOn || null) !== (page.signedOn ?? null)) changes.signedOn = signedOn || null;
    if (Object.keys(changes).length === 0) return setProblem('Change something first.');
    setProblem(null);
    setSaving(true);
    try {
      await onConfirm(changes);
      onClose();
    } catch {
      // The reason was shown. The dialog stays open with what was typed.
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal title={`Details of ${pageLabel(page).toLowerCase()}`} onClose={onClose}>
      <form noValidate onSubmit={submit} className="space-y-4">
        <Field label="Page number">
          <input type="number" min={1} max={9999} className="pcpc-input w-32" value={number} onChange={(event) => setNumber(event.target.value)} />
        </Field>
        <fieldset className="space-y-3">
          <legend className="pcpc-eyebrow mb-1">Who signed this page? (optional)</legend>
          <Field label="Name">
            <input className="pcpc-input" maxLength={120} value={name} onChange={(event) => setName(event.target.value)} />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Organisation">
              <input className="pcpc-input" maxLength={120} value={organisation} onChange={(event) => setOrganisation(event.target.value)} />
            </Field>
            <Field label="Role">
              <input className="pcpc-input" maxLength={120} value={role} onChange={(event) => setRole(event.target.value)} />
            </Field>
          </div>
          <Field label="Date signed">
            <input type="date" className="pcpc-input w-48" value={signedOn} onChange={(event) => setSignedOn(event.target.value)} />
          </Field>
        </fieldset>
        {problem && <p role="alert" className="text-xs text-danger">{problem}</p>}
        <div className="flex justify-end gap-2 border-t border-border pt-4">
          <button type="button" onClick={onClose} className="pcpc-btn pcpc-btn-secondary min-h-11">Cancel</button>
          <button type="submit" disabled={saving} className="pcpc-btn pcpc-btn-primary min-h-11 disabled:opacity-60">{saving ? 'Saving\u2026' : 'Save'}</button>
        </div>
      </form>
    </Modal>
  );
}
