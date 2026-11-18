'use client';

import { useState } from 'react';

import type { SuggestionStatus } from '@/types/api';

type Decision = Exclude<SuggestionStatus, 'submitted'>;

const WORDS: Record<Decision, { title: string; hint: string; button: string }> = {
  accepted: { title: 'Accept this suggestion', hint: 'It will be carried forward. Accepting does not create an instruction: you write that yourself when you are ready.', button: 'Accept' },
  noted: { title: 'Note this suggestion', hint: 'Recorded and kept in view, with no commitment to act on it.', button: 'Note it' },
  declined: { title: 'Decline this suggestion', hint: 'The person who wrote it will be told why.', button: 'Decline' },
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
    if (decision === 'declined' && reason.trim().length < 3) return setProblem('Say why it is declined.');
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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 backdrop-blur-xs" role="dialog" aria-modal="true" aria-label={`${words.title} ${reference}`}>
      <form onSubmit={submit} noValidate className="pcpc-card w-full max-w-md space-y-3 border border-border bg-card p-5 shadow-lg">
        <h3 className="font-bold">{words.title} <span className="text-muted-foreground">({reference})</span></h3>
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
    </div>
  );
}
