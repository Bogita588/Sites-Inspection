'use client';

import { useState } from 'react';

import { Modal } from '@/components/ui/Modal';
import type { SuggestionStatus } from '@/types/api';

type Decision = Exclude<SuggestionStatus, 'submitted'>;

const WORDS: Record<Decision, { title: string; hint: string; button: string }> = {
  accepted: { title: 'Approve this suggestion', hint: 'It will be acted on. Approving does not write the instruction: you write it from this suggestion next, with the button that appears.', button: 'Approve' },
  noted: { title: 'Noted suggestion', hint: 'An older answer that is no longer given.', button: 'Note it' },
  declined: { title: 'Close this suggestion with no instruction', hint: 'It will not be directed as an instruction. The person who wrote it will be told why.', button: 'Close it' },
};

/** The project manager's decision on a suggestion. A decline needs a reason; for the others it is optional. */
export function DecideSuggestionDialog({ reference, decision, onConfirm, onClose }: { reference: string; decision: Decision; onConfirm: (reason: string) => Promise<void>; onClose: () => void }) {
  const [reason, setReason] = useState('');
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
      await onConfirm(reason.trim());
      onClose();
    } catch {
      // The page has already said why.
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal title={`${words.title} ${reference}`} onClose={onClose}>
      <form onSubmit={submit} noValidate className="space-y-3">
        <p className="text-xs text-muted-foreground">{words.hint}</p>
        <div>
          <label htmlFor="decision-reason" className="pcpc-eyebrow mb-1 block">{decision === 'declined' ? 'Reason *' : 'Comment (optional)'}</label>
          <textarea id="decision-reason" rows={3} value={reason} onChange={(event) => setReason(event.target.value)} className="pcpc-input h-auto py-2 text-xs" />
        </div>
        {problem && <p role="alert" className="text-xs text-danger">{problem}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="pcpc-btn pcpc-btn-secondary text-xs">Cancel</button>
          <button type="submit" disabled={saving} className="pcpc-btn pcpc-btn-primary text-xs disabled:opacity-60">{saving ? 'Saving...' : words.button}</button>
        </div>
      </form>
    </Modal>
  );
}
