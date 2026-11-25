'use client';

import { useState } from 'react';

import { Modal } from '@/components/ui/Modal';
import { roleLabel } from '@/lib/format';
import type { ProjectMember } from '@/types/api';

export interface CloseDraft {
  id: string;
  reference: string;
  title: string;
}

export interface CloseValues {
  attendedUserIds: string[];
  issueInstructionIds: string[];
  discardInstructionIds: string[];
}

/**
 * The project manager or a consultant closes an inspection after the closing meeting. Two things happen together: who was present is recorded
 * (a contractor representative who was there has received the instructions), and any instruction still a draft is issued or discarded.
 * Instructions already issued need nothing here. Closing locks the page.
 */
export function CloseInspectionDialog({
  reference,
  members,
  drafts = [],
  onConfirm,
  onClose,
}: {
  reference: string;
  members: ProjectMember[];
  /** The instructions still drafts on this inspection. Each must be issued or discarded. */
  drafts?: CloseDraft[];
  onConfirm: (values: CloseValues) => Promise<void>;
  onClose: () => void;
}) {
  const people = members.filter((member) => member.status === 'active');
  const [present, setPresent] = useState<string[]>([]);
  const [discard, setDiscard] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const issuing = drafts.filter((draft) => !discard.includes(draft.id));

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (saving) return;
    if (present.length === 0) return setProblem('Record who was present.');
    setProblem(null);
    setSaving(true);
    try {
      await onConfirm({
        attendedUserIds: present,
        issueInstructionIds: issuing.map((draft) => draft.id),
        discardInstructionIds: discard,
      });
      onClose();
    } catch {
      // The reason was shown. The dialog stays open with the choices as they were.
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal title={`Close ${reference}`} onClose={onClose}>
      <form noValidate onSubmit={submit} className="space-y-5">
        <p className="text-sm">Closing locks its Site Instruction Manual page. Do this after the closing meeting.</p>

        <fieldset className="space-y-1">
          <legend className="pcpc-eyebrow mb-1">1. Who was present?</legend>
          <p className="text-xs text-muted-foreground">A contractor representative who was present has received every instruction of this inspection.</p>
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

        {drafts.length > 0 && (
          <fieldset className="space-y-1" aria-label="Instructions from this inspection">
            <legend className="pcpc-eyebrow mb-1">2. Instructions from this inspection</legend>
            <p className="text-xs text-muted-foreground">These were saved as drafts, so the contractor has not seen them yet. They are issued together. Untick one that should not go out; it is discarded.</p>
            {drafts.map((draft) => (
              <label key={draft.id} className="flex min-h-11 items-start gap-2 py-1 text-sm">
                <input
                  type="checkbox"
                  className="mt-0.5 size-4"
                  checked={!discard.includes(draft.id)}
                  onChange={(event) => setDiscard(event.target.checked ? discard.filter((id) => id !== draft.id) : [...discard, draft.id])}
                />
                <span>
                  <span className="font-bold">{draft.reference}</span> {draft.title}
                  {discard.includes(draft.id) && <span className="ml-2 text-xs text-danger">Will be discarded, not issued</span>}
                </span>
              </label>
            ))}
          </fieldset>
        )}

        {problem && <p role="alert" className="text-xs text-danger">{problem}</p>}
        <div className="flex justify-end gap-2 border-t border-border pt-4">
          <button type="button" onClick={onClose} className="pcpc-btn pcpc-btn-secondary min-h-11">Cancel</button>
          <button type="submit" disabled={saving} className="pcpc-btn pcpc-btn-primary min-h-11 disabled:opacity-60">{saving ? 'Closing…' : issuing.length > 0 ? `Issue ${issuing.length} and close inspection` : 'Close inspection'}</button>
        </div>
      </form>
    </Modal>
  );
}
