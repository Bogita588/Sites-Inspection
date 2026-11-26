'use client';

import { useState } from 'react';

import { Modal } from '@/components/ui/Modal';
import type { SuggestionStatus } from '@/types/api';

type Decision = Exclude<SuggestionStatus, 'submitted'>;

const WORDS: Record<Decision, { title: string; hint: string; button: string }> = {
  accepted: { title: 'Approve this suggestion', hint: 'It will be acted on. Approving does not write the instruction: you write it yourself next, or choose a consultant below to write it.', button: 'Approve' },
  noted: { title: 'Noted suggestion', hint: 'An older answer that is no longer given.', button: 'Note it' },
  declined: { title: 'Close this suggestion with no instruction', hint: 'It will not be directed as an instruction. The person who wrote it will be told why.', button: 'Close it' },
};

export type { Decision as SuggestionDecision };

/** The project manager's decision on a suggestion, as a form: it is shown in a dialog on the Suggestions screen and in place on Follow-up. A decline needs a reason; for the others it is optional. */
export function DecideSuggestionForm({ reference, decision, onConfirm, onClose, writers = [] }: { reference: string; decision: Decision; onConfirm: (reason: string, writerId?: string) => Promise<void>; onClose: () => void; writers?: { userId: string; fullName: string }[] }) {
  const [reason, setReason] = useState('');
  const [writer, setWriter] = useState('');
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const words = WORDS[decision];

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (saving) return;
    if (decision === 'declined' && reason.trim().length < 3) return setProblem('Say why no instruction will be written.');
    setProblem(null);
    setSaving(true);
    try {
      await (decision === 'accepted' && writer ? onConfirm(reason.trim(), writer) : onConfirm(reason.trim()));
      onClose();
    } catch {
      // The page has already said why.
    } finally {
      setSaving(false);
    }
  }

  return (
      <form onSubmit={submit} noValidate className="space-y-3" aria-label={`${words.title} ${reference}`}>
        <p className="text-xs text-muted-foreground">{words.hint}</p>
        <div>
          <label htmlFor="decision-reason" className="pcpc-eyebrow mb-1 block">{decision === 'declined' ? 'Reason *' : 'Comment (optional)'}</label>
          <textarea id="decision-reason" rows={3} value={reason} onChange={(event) => setReason(event.target.value)} className="pcpc-input h-auto py-2 text-xs" />
        </div>
        {decision === 'accepted' && writers.length > 0 && (
          <div>
            <label htmlFor="decision-writer" className="pcpc-eyebrow mb-1 block">Who writes the instruction</label>
            <select id="decision-writer" value={writer} onChange={(event) => setWriter(event.target.value)} className="pcpc-input text-xs">
              <option value="">I will write it</option>
              {writers.map((person) => <option key={person.userId} value={person.userId}>{person.fullName}</option>)}
            </select>
          </div>
        )}
        {problem && <p role="alert" className="text-xs text-danger">{problem}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="pcpc-btn pcpc-btn-secondary text-xs">Cancel</button>
          <button type="submit" disabled={saving} className="pcpc-btn pcpc-btn-primary text-xs disabled:opacity-60">{saving ? 'Saving...' : words.button}</button>
        </div>
      </form>
  );
}

/** The same decision in a dialog. */
export function DecideSuggestionDialog(props: { reference: string; decision: Decision; onConfirm: (reason: string, writerId?: string) => Promise<void>; onClose: () => void; writers?: { userId: string; fullName: string }[] }) {
  return (
    <Modal title={`${WORDS[props.decision].title} ${props.reference}`} onClose={props.onClose}>
      <DecideSuggestionForm {...props} />
    </Modal>
  );
}
