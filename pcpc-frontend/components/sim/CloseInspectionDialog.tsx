'use client';

import { useState } from 'react';

import { Modal } from '@/components/ui/Modal';
import { roleLabel } from '@/lib/format';
import type { ProjectMember } from '@/types/api';

/**
 * The project manager closes an inspection and records who was present. Closing locks the page: from then on its records can still
 * be corrected, but never without saying why.
 */
export function CloseInspectionDialog({
  reference,
  members,
  onConfirm,
  onClose,
}: {
  reference: string;
  members: ProjectMember[];
  onConfirm: (attendedUserIds: string[]) => Promise<void>;
  onClose: () => void;
}) {
  const people = members.filter((member) => member.status === 'active');
  const [present, setPresent] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (saving) return;
    if (present.length === 0) return setProblem('Record who was present.');
    setProblem(null);
    setSaving(true);
    try {
      await onConfirm(present);
      onClose();
    } catch {
      // The reason was shown. The dialog stays open with the choices as they were.
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal title={`Close ${reference}`} onClose={onClose}>
      <form noValidate onSubmit={submit} className="space-y-4">
        <p className="text-sm">Closing locks its Site Instruction Manual page. Tick everyone who was present at this inspection.</p>
        <fieldset className="space-y-1">
          <legend className="pcpc-eyebrow mb-1">Who was present?</legend>
          {people.length === 0 && <p className="text-xs text-muted-foreground">There is nobody on this project yet.</p>}
          {people.map((member) => (
            <label key={member.userId} className="flex min-h-11 items-center gap-2 text-sm">
              <input
                type="checkbox"
                className="size-4"
                checked={present.includes(member.userId)}
                onChange={(event) => setPresent(event.target.checked ? [...present, member.userId] : present.filter((id) => id !== member.userId))}
              />
              <span className="font-bold">{member.fullName}</span>
              <span className="text-xs text-muted-foreground">{`${roleLabel(member.role)} · ${member.organisationName}`}</span>
            </label>
          ))}
        </fieldset>
        {problem && <p role="alert" className="text-xs text-danger">{problem}</p>}
        <div className="flex justify-end gap-2 border-t border-border pt-4">
          <button type="button" onClick={onClose} className="pcpc-btn pcpc-btn-secondary min-h-11">Cancel</button>
          <button type="submit" disabled={saving} className="pcpc-btn pcpc-btn-primary min-h-11 disabled:opacity-60">{saving ? 'Closing\u2026' : 'Close inspection'}</button>
        </div>
      </form>
    </Modal>
  );
}
