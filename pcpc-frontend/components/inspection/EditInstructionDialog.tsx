'use client';

import { useState } from 'react';

import { Field } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Modal';
import { INSTRUCTION_TYPE_INFO, INSTRUCTION_TYPES } from '@/lib/instruction-types';
import type { InstructionType } from '@/types/api';
import type { SiteInstruction } from '@/types/view';

export interface InstructionEdit {
  expectedVersion: number;
  reason: string;
  title?: string;
  body?: string;
  instructionType?: InstructionType;
  dueDate?: string;
  affectsBoq?: boolean;
}

/**
 * Edits an instruction the contractor has NOT acknowledged yet. Once they acknowledge it, it is what they are working to, so it can
 * no longer be edited: a follow-up instruction is issued instead. Every edit needs a reason, and the history keeps the original.
 */
export function EditInstructionDialog({ instruction, onConfirm, onClose }: { instruction: SiteInstruction; onConfirm: (edit: InstructionEdit) => Promise<void>; onClose: () => void }) {
  const [body, setBody] = useState(instruction.body);
  const [title, setTitle] = useState(instruction.title);
  const [type, setType] = useState<InstructionType | ''>(instruction.instructionType ?? '');
  const [dueDate, setDueDate] = useState(instruction.dueDate ?? '');
  const [affectsBoq, setAffectsBoq] = useState(Boolean(instruction.affectsBoq));
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (saving) return;
    const changes: Omit<InstructionEdit, 'expectedVersion' | 'reason'> = {};
    if (body.trim() !== instruction.body) changes.body = body.trim();
    if (title.trim() !== instruction.title) changes.title = title.trim();
    if (type && type !== instruction.instructionType) changes.instructionType = type;
    if (dueDate && dueDate !== instruction.dueDate) changes.dueDate = dueDate;
    if (affectsBoq !== Boolean(instruction.affectsBoq)) changes.affectsBoq = affectsBoq;
    if (body.trim().length < 3) return setProblem('Say what the contractor must do.');
    if (Object.keys(changes).length === 0) return setProblem('Change something first.');
    if (reason.trim().length < 5) return setProblem('Say why it is being changed. The contractor reads this.');
    setProblem(null);
    setSaving(true);
    try {
      await onConfirm({ expectedVersion: instruction.version, reason: reason.trim(), ...changes });
      onClose();
    } catch {
      // The reason was shown. The dialog stays open with what was typed.
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal title={`Edit ${instruction.reference}`} onClose={onClose}>
      <form noValidate onSubmit={submit} className="space-y-4">
        <p className="text-xs text-muted-foreground">
          The contractor has not acknowledged this yet, so it can still be edited. Once they acknowledge it, it can no longer be edited: you would
          issue a follow-up instead. The history keeps the original wording.
        </p>
        <Field label="What the contractor must do" required>
          <textarea className="pcpc-input h-auto py-2" rows={4} value={body} onChange={(event) => setBody(event.target.value)} />
        </Field>
        <Field label="Title (optional)">
          <input className="pcpc-input" maxLength={200} value={title} onChange={(event) => setTitle(event.target.value)} />
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="What is it for?">
            <select className="pcpc-input" value={type} onChange={(event) => setType(event.target.value as InstructionType | '')}>
              {!instruction.instructionType && <option value="">No type</option>}
              {INSTRUCTION_TYPES.map((entry) => <option key={entry} value={entry}>{INSTRUCTION_TYPE_INFO[entry].label}</option>)}
            </select>
          </Field>
          <Field label="Deadline">
            <input type="date" className="pcpc-input" value={dueDate} onChange={(event) => setDueDate(event.target.value)} />
          </Field>
        </div>
        <label className="flex min-h-11 items-center gap-2 text-sm">
          <input type="checkbox" className="size-4" checked={affectsBoq} onChange={(event) => setAffectsBoq(event.target.checked)} />
          Affects the BOQ / has a financial impact
        </label>
        <Field label="Why is it being changed?" required>
          <textarea className="pcpc-input h-auto py-2" rows={2} maxLength={1000} value={reason} onChange={(event) => setReason(event.target.value)} />
        </Field>
        {problem && <p role="alert" className="text-xs text-danger">{problem}</p>}
        <div className="flex justify-end gap-2 border-t border-border pt-4">
          <button type="button" onClick={onClose} className="pcpc-btn pcpc-btn-secondary min-h-11">Cancel</button>
          <button type="submit" disabled={saving} className="pcpc-btn pcpc-btn-primary min-h-11 disabled:opacity-60">{saving ? 'Saving\u2026' : 'Save the edit'}</button>
        </div>
      </form>
    </Modal>
  );
}
