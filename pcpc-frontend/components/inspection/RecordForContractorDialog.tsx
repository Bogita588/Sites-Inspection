'use client';

import { useId, useState } from 'react';

import { Modal } from '@/components/ui/Modal';
import { PhotoField } from '@/components/ui/PhotoField';
import { NEEDS_WORDS, RECORD_ACTIONS, RECORD_ACTION_LABEL, RECORD_METHODS, RECORD_METHOD_LABEL, type RecordAction, type RecordMethod } from '@/lib/instruction-records';
import { useMembers, useRecordForContractor, useUploadEvidence } from '@/lib/queries';
import { errorMessage } from '@/lib/errors';
import { useSave } from '@/lib/use-save';

/** The time shown in the box: now, in the person's own clock, as the box wants it (2026-11-23T10:15). */
function localNow(): string {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

/**
 * For the people who write instructions: write down what a contractor told them by phone, WhatsApp or on site. The instruction then moves
 * as if the contractor had done it, and everyone sees who wrote it down, how it was said and when.
 */
export function RecordForContractorDialog({ projectId, instructionId, reference, onClose }: { projectId: string; instructionId: string; reference: string; onClose: () => void }) {
  const members = useMembers(projectId);
  const record = useRecordForContractor(projectId);
  const upload = useUploadEvidence(projectId);
  const save = useSave();
  const ids = { who: useId(), what: useId(), how: useId(), when: useId(), note: useId() };

  const reps = (members.data ?? []).filter((member) => member.role === 'contractor_representative' && member.status === 'active');
  const [who, setWho] = useState('');
  const [action, setAction] = useState<RecordAction>('acknowledge');
  const [method, setMethod] = useState<RecordMethod>('phone_call');
  const [when, setWhen] = useState(localNow);
  const [note, setNote] = useState('');
  const [photos, setPhotos] = useState<File[]>([]);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const person = who || (reps.length === 1 ? reps[0]!.userId : '');
  const needsWords = NEEDS_WORDS.includes(action);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!person) return setProblem('Choose who said it.');
    if (needsWords && note.trim().length < 3) return setProblem('Write what was said.');
    const at = new Date(when);
    if (Number.isNaN(at.getTime())) return setProblem('Say when it happened.');
    if (at.getTime() > Date.now() + 5 * 60_000) return setProblem('The time cannot be in the future.');
    setProblem(null);
    setBusy(true);
    try {
      await save(async () => {
        // The photos go up first, so nothing is written down as done while a photo is still missing.
        for (const file of photos) await upload.mutateAsync({ entityType: 'instruction', entityId: instructionId, file });
        await record.mutateAsync({ instructionId, contactUserId: person, action, method, happenedAt: at.toISOString(), ...(note.trim() ? { note: note.trim() } : {}) });
      }, `Recorded on ${reference}.`);
      onClose();
    } catch (error) {
      setProblem(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title="Record for the contractor" onClose={onClose}>
      <form onSubmit={submit} noValidate className="space-y-4">
        <p className="text-xs text-muted-foreground">
          Write down what the contractor told you. The instruction moves on as if they had done it, and it shows that you wrote it down.
        </p>
        <div>
          <label htmlFor={ids.who} className="pcpc-eyebrow mb-1 block">Who said it *</label>
          <select id={ids.who} className="pcpc-input min-h-11 text-xs" value={person} onChange={(event) => setWho(event.target.value)}>
            <option value="">Choose a contractor representative</option>
            {reps.map((rep) => (
              <option key={rep.userId} value={rep.userId}>{rep.fullName}</option>
            ))}
          </select>
          {members.isSuccess && reps.length === 0 && <p className="mt-1 text-xs text-muted-foreground">There is no contractor representative on this project yet.</p>}
        </div>
        <div>
          <label htmlFor={ids.what} className="pcpc-eyebrow mb-1 block">What they did *</label>
          <select id={ids.what} className="pcpc-input min-h-11 text-xs" value={action} onChange={(event) => setAction(event.target.value as RecordAction)}>
            {RECORD_ACTIONS.map((entry) => (
              <option key={entry} value={entry}>{RECORD_ACTION_LABEL[entry]}</option>
            ))}
          </select>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor={ids.how} className="pcpc-eyebrow mb-1 block">How they told you *</label>
            <select id={ids.how} className="pcpc-input min-h-11 text-xs" value={method} onChange={(event) => setMethod(event.target.value as RecordMethod)}>
              {RECORD_METHODS.map((entry) => (
                <option key={entry} value={entry}>{RECORD_METHOD_LABEL[entry]}</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor={ids.when} className="pcpc-eyebrow mb-1 block">When *</label>
            <input id={ids.when} type="datetime-local" className="pcpc-input min-h-11 text-xs" value={when} max={localNow()} onChange={(event) => setWhen(event.target.value)} />
          </div>
        </div>
        <div>
          <label htmlFor={ids.note} className="pcpc-eyebrow mb-1 block">{needsWords ? 'What was said *' : 'What was said (optional)'}</label>
          <textarea id={ids.note} rows={3} className="pcpc-input h-auto py-2 text-xs" value={note} onChange={(event) => setNote(event.target.value)} />
        </div>
        <PhotoField label="Photos they sent (optional)" files={photos} onChange={setPhotos} hint="Photos the contractor sent you, for example on WhatsApp." />
        {problem && <p role="alert" className="text-xs font-semibold text-danger">{problem}</p>}
        <div className="flex justify-end gap-2 border-t border-border pt-4">
          <button type="button" onClick={onClose} className="pcpc-btn pcpc-btn-secondary min-h-11">Cancel</button>
          <button type="submit" disabled={busy} className="pcpc-btn pcpc-btn-primary min-h-11 disabled:opacity-60">
            {busy ? 'Recording...' : 'Record it'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
