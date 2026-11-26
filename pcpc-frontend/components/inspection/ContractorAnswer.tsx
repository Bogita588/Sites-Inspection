'use client';

import { useId, useState } from 'react';

/** What the contractor can say to an issued instruction, in place: acknowledge it, ask for more information, decline it, or report the work done. */
type Mode = 'ask' | 'decline' | 'done';

const COPY: Record<Mode, { label: string; field: string; send: string; hint: string }> = {
  ask: { label: 'Ask for more information', field: 'Your question', send: 'Send the question', hint: 'The instruction stays in force while you wait for the answer.' },
  decline: { label: 'Decline', field: 'Why you decline', send: 'Send the decline', hint: 'Say why. The instruction stays in force until the writer amends or withdraws it.' },
  done: { label: 'Work complete', field: 'What was done', send: 'Send: work complete', hint: 'Add your photographs above first. They help the person who checks the work.' },
};

export function ContractorAnswer({
  status,
  ask,
  busy,
  onAcknowledge,
  onSend,
}: {
  status: string;
  /** The contractor's own last question or decline that nobody has answered yet. */
  ask: { kind: 'clarification_request' | 'decline'; body: string } | null;
  busy: boolean;
  onAcknowledge: () => Promise<boolean>;
  onSend: (mode: Mode, words: string) => Promise<boolean>;
}) {
  const [mode, setMode] = useState<Mode | null>(null);
  const [words, setWords] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const id = useId();

  if (!['issued', 'acknowledged', 'in_progress', 'reopened'].includes(status)) return null;
  if (ask) {
    return (
      <section aria-label="Your answer" className="space-y-1 rounded-md border border-warning/40 bg-warning-soft/30 p-3 text-xs">
        <p className="font-bold">{ask.kind === 'decline' ? 'You declined' : 'You asked'}</p>
        <p className="whitespace-pre-wrap italic">&ldquo;{ask.body}&rdquo;</p>
        <p className="text-muted-foreground">Waiting for PLENG to answer. The instruction stays in force.</p>
      </section>
    );
  }

  const choose = (next: Mode) => {
    setMode(next);
    setWords('');
    setProblem(null);
  };
  const send = async () => {
    if (!mode) return;
    const text = words.trim();
    if (text.length < 5) {
      setProblem(mode === 'done' ? 'Say what was done.' : mode === 'decline' ? 'Say why you decline.' : 'Write your question first.');
      return;
    }
    if (await onSend(mode, text)) {
      setMode(null);
      setWords('');
    }
  };

  return (
    <section aria-label="Your answer" className="space-y-2 rounded-md border border-primary bg-primary-soft p-3">
      <div className="pcpc-eyebrow">Your answer</div>
      <div className="flex flex-wrap gap-2 [&>.pcpc-btn]:w-full sm:[&>.pcpc-btn]:w-auto">
        {status === 'issued' && (
          <button type="button" disabled={busy} className="pcpc-btn pcpc-btn-primary min-h-11 text-xs" onClick={() => void onAcknowledge()}>
            Acknowledge
          </button>
        )}
        {status !== 'issued' && (
          <button type="button" aria-pressed={mode === 'done'} className="pcpc-btn pcpc-btn-primary min-h-11 text-xs" onClick={() => choose('done')}>
            {COPY.done.label}
          </button>
        )}
        <button type="button" aria-pressed={mode === 'ask'} className="pcpc-btn pcpc-btn-secondary min-h-11 text-xs" onClick={() => choose('ask')}>
          {COPY.ask.label}
        </button>
        <button type="button" aria-pressed={mode === 'decline'} className="pcpc-btn pcpc-btn-secondary min-h-11 text-xs text-danger" onClick={() => choose('decline')}>
          {COPY.decline.label}
        </button>
      </div>
      {mode && (
        <div className="space-y-1.5">
          <label htmlFor={id} className="block text-xs font-semibold">{`${COPY[mode].field} *`}</label>
          <textarea id={id} rows={3} className="pcpc-input h-auto py-2 text-xs" value={words} maxLength={5000} onChange={(event) => setWords(event.target.value)} />
          <p className="text-xs text-muted-foreground">{COPY[mode].hint}</p>
          {problem && <p role="alert" className="text-xs font-semibold text-danger">{problem}</p>}
          <div className="flex gap-2">
            <button type="button" disabled={busy} className="pcpc-btn pcpc-btn-primary min-h-11 text-xs disabled:opacity-60" onClick={() => void send()}>{COPY[mode].send}</button>
            <button type="button" className="pcpc-btn pcpc-btn-secondary min-h-11 text-xs" onClick={() => setMode(null)}>Cancel</button>
          </div>
        </div>
      )}
    </section>
  );
}
