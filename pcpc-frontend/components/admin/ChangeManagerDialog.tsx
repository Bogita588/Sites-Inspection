'use client';

import { useState } from 'react';

import { Field } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Modal';
import { roleLabel } from '@/lib/format';
import type { ProjectMember } from '@/types/api';

/**
 * The administrator puts someone else in charge of a project, for example when the project manager is on leave or has left. The new
 * project manager is chosen from the PLENG consultants already on the project. The previous one stays on it as a consultant, and the
 * change is recorded with the reason.
 */
export function ChangeManagerDialog({ members, onConfirm, onClose }: { members: ProjectMember[]; onConfirm: (userId: string, reason: string) => Promise<void>; onClose: () => void }) {
  const active = members.filter((member) => member.status === 'active');
  const current = active.find((member) => member.role === 'project_manager');
  const candidates = active.filter((member) => member.role === 'consultant');
  const [userId, setUserId] = useState('');
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (saving) return;
    if (!userId) return setProblem('Choose who takes over.');
    if (reason.trim().length < 5) return setProblem('Say why the project manager is being changed.');
    setProblem(null);
    setSaving(true);
    try {
      await onConfirm(userId, reason.trim());
      onClose();
    } catch {
      // The reason was shown. The dialog stays open with what was typed.
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal title="Change the project manager" onClose={onClose}>
      <form noValidate onSubmit={submit} className="space-y-4">
        <p className="text-sm">
          {current ? <>The project manager is now <strong>{current.fullName}</strong>. </> : null}
          They stay on the project as a consultant. The change is recorded with your reason.
        </p>
        <Field label="Who takes over?" required hint={candidates.length === 0 ? 'Add a consultant to the project first.' : 'Chosen from the consultants on this project.'}>
          <select className="pcpc-input" value={userId} onChange={(event) => setUserId(event.target.value)}>
            <option value="">Choose a consultant</option>
            {candidates.map((member) => <option key={member.userId} value={member.userId}>{`${member.fullName} (${roleLabel(member.role)})`}</option>)}
          </select>
        </Field>
        <Field label="Why?" required hint="For example: on leave, or has left.">
          <textarea className="pcpc-input h-auto py-2" rows={2} maxLength={1000} value={reason} onChange={(event) => setReason(event.target.value)} />
        </Field>
        {problem && <p role="alert" className="text-xs text-danger">{problem}</p>}
        <div className="flex justify-end gap-2 border-t border-border pt-4">
          <button type="button" onClick={onClose} className="pcpc-btn pcpc-btn-secondary min-h-11">Cancel</button>
          <button type="submit" disabled={saving} className="pcpc-btn pcpc-btn-primary min-h-11 disabled:opacity-60">{saving ? 'Changing\u2026' : 'Change the project manager'}</button>
        </div>
      </form>
    </Modal>
  );
}
