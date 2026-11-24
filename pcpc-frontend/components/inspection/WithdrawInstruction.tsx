'use client';

import { useState } from 'react';

import { Field } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Modal';

/**
 * Withdraws an issued instruction. It is never deleted: the contractor still sees it, marked withdrawn, with the reason written here.
 * `onWithdraw` says whether it worked (the page shows the reason when it did not).
 */
export function WithdrawInstruction({ reference, onWithdraw }: { reference: string; onWithdraw: (reason: string) => Promise<boolean> }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const ready = reason.trim().length >= 5;

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (saving || !ready) return;
    setSaving(true);
    try {
      if (await onWithdraw(reason.trim())) {
        setOpen(false);
        setReason('');
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <button type="button" className="pcpc-btn pcpc-btn-secondary min-h-11 text-xs" onClick={() => setOpen(true)}>Withdraw instruction</button>
      {open && (
        <Modal title={`Withdraw ${reference}`} onClose={() => setOpen(false)}>
          <form onSubmit={submit} className="space-y-4">
            <p className="text-sm">The instruction is not deleted. The contractor is told, still sees it marked withdrawn with your reason, and can no longer respond to it. A withdrawn instruction cannot be brought back; issue a new one if needed.</p>
            <Field label="Why is it being withdrawn?" required>
              <textarea value={reason} onChange={(e) => setReason(e.target.value)} className="pcpc-input" rows={3} maxLength={1000} required minLength={5} />
            </Field>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setOpen(false)} className="pcpc-btn min-h-11">Cancel</button>
              <button type="submit" disabled={saving || !ready} className="pcpc-btn pcpc-btn-primary min-h-11 disabled:opacity-60">{saving ? 'Withdrawing…' : 'Withdraw instruction'}</button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}
