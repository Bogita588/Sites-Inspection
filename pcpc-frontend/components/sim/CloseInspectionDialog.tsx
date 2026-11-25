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
  /** The contractor acknowledged the whole set at the closing meeting. Written down by the project manager. */
  acknowledgement?: { contactUserId: string; method: 'in_person'; happenedAt: string };
}

/**
 * The project manager or a consultant closes an inspection after the closing meeting. Three things happen together: who was present is recorded, the
 * instructions written during the walk-round are issued (or discarded) as one set, and, if the contractor signed the Site Instruction
 * Book at the meeting, their acknowledgement of the whole set is recorded. Closing locks the page.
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
  const contractors = people.filter((member) => member.role === 'contractor_representative');
  const [present, setPresent] = useState<string[]>([]);
  const [discard, setDiscard] = useState<string[]>([]);
  const [acknowledged, setAcknowledged] = useState(false);
  const [contractorId, setContractorId] = useState(contractors.length === 1 ? contractors[0]!.userId : '');
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const issuing = drafts.filter((draft) => !discard.includes(draft.id));

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (saving) return;
    if (present.length === 0) return setProblem('Record who was present.');
    if (acknowledged && !contractorId) return setProblem('Choose which contractor representative acknowledged.');
    setProblem(null);
    setSaving(true);
    try {
      await onConfirm({
        attendedUserIds: present,
        issueInstructionIds: issuing.map((draft) => draft.id),
        discardInstructionIds: discard,
        ...(acknowledged && issuing.length > 0 ? { acknowledgement: { contactUserId: contractorId, method: 'in_person' as const, happenedAt: new Date().toISOString() } } : {}),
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
            <p className="text-xs text-muted-foreground">They are issued to the contractor together. Untick one the contractor disagreed with at the meeting; it stays out and can be reworded and issued on its own later.</p>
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

        {issuing.length > 0 && (
          <fieldset className="space-y-2" aria-label="Contractor acknowledgement">
            <legend className="pcpc-eyebrow mb-1">{drafts.length > 0 ? '3. Did the contractor acknowledge them?' : '2. Did the contractor acknowledge them?'}</legend>
            <label className="flex min-h-11 items-start gap-2 text-sm">
              <input type="checkbox" className="mt-0.5 size-4" checked={acknowledged} onChange={(event) => setAcknowledged(event.target.checked)} />
              <span>The contractor acknowledged all {issuing.length} at the meeting (they signed the Site Instruction Book).</span>
            </label>
            {acknowledged && (
              <div>
                <label htmlFor="ack-contractor" className="pcpc-eyebrow">Contractor representative</label>
                <select id="ack-contractor" className="pcpc-input mt-1 min-h-11" value={contractorId} onChange={(event) => setContractorId(event.target.value)}>
                  <option value="">Choose who acknowledged</option>
                  {contractors.map((member) => (
                    <option key={member.userId} value={member.userId}>{member.fullName}</option>
                  ))}
                </select>
              </div>
            )}
            {!acknowledged && <p className="text-xs text-muted-foreground">If not, the instructions stay issued until the contractor acknowledges them all in one tap, or you record it later.</p>}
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
