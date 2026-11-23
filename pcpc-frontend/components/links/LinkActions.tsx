'use client';

import { useId, useState } from 'react';

import { EvidencePicker } from '@/components/sim/EvidencePicker';
import { forgetPass, linkErrorMessage, needsNewCode, readStoredPass, storePass, uploadLinkFile, useLinkAction, useSendLinkCode, useVerifyLinkCode, type LinkActionRequest } from '@/lib/email-links';
import type { ApiLinkView, LinkAction } from '@/types/api';

type Valid = Extract<ApiLinkView, { state: 'valid' }>;

const CHOICES: Record<LinkAction, { button: string; title: string; confirm?: string; done: string }> = {
  acknowledge: { button: 'Acknowledge this instruction', title: 'Acknowledge', confirm: 'This tells PLENG you have received this instruction and will act on it. It is recorded with your name and the time.', done: 'Acknowledged. PLENG has been told.' },
  start_work: { button: 'Start work', title: 'Start work', confirm: 'This tells PLENG the work has started.', done: 'Marked as in progress.' },
  submit_work: { button: 'Send finished work for checking', title: 'Send finished work', done: 'Sent for checking. PLENG has been told.' },
  ask_question: { button: 'Ask a question', title: 'Ask a question', done: 'Your question has been sent to PLENG.' },
  respond: { button: 'Add a progress note', title: 'Add a progress note', done: 'Your note has been added.' },
};

/**
 * What a contractor can do from the email link: first confirm it is them with a code sent to their own email, then act. Every action is the
 * app's own (the server runs the same rules), so a button only appears when the instruction's state and the person's role allow it.
 */
export function LinkActions({ token, view }: { token: string; view: Valid }) {
  const { actions } = view;
  const [pass, setPass] = useState<string | null>(() => (typeof window === 'undefined' ? null : readStoredPass(token)));
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [chosen, setChosen] = useState<LinkAction | null>(null);
  const [text, setText] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const codeId = useId();
  const textId = useId();
  const sendCode = useSendLinkCode(token);
  const verify = useVerifyLinkCode(token);
  const act = useLinkAction(token, pass ?? '');

  if (actions.blockedReason) {
    return (
      <section aria-label="What you can do" className="space-y-2">
        <div className="pcpc-eyebrow">What you can do</div>
        <p className="text-sm text-muted-foreground">{actions.blockedReason}</p>
      </section>
    );
  }
  if (actions.available.length === 0) return done ? <p role="status" className="rounded-md border border-border bg-sunken/40 p-3 text-sm">{done}</p> : null;

  async function requestCode(): Promise<void> {
    setProblem(null);
    try {
      setSentTo((await sendCode.mutateAsync()).sentTo);
      setCode('');
    } catch (error) {
      setProblem(linkErrorMessage(error));
    }
  }

  async function checkCode(): Promise<void> {
    setProblem(null);
    try {
      const result = await verify.mutateAsync(code.trim());
      storePass(token, result.pass, result.expiresAt);
      setPass(result.pass);
      setSentTo(null);
    } catch (error) {
      setProblem(linkErrorMessage(error));
    }
  }

  function choose(action: LinkAction): void {
    setChosen(action);
    setText('');
    setFiles([]);
    setProblem(null);
    setDone(null);
  }

  async function submit(): Promise<void> {
    if (!chosen || !pass) return;
    setBusy(true);
    setProblem(null);
    try {
      if (chosen === 'submit_work') {
        // Photos go first. If any one fails, nothing is sent for checking, so the work is never sent half-evidenced.
        for (const file of files) await uploadLinkFile(token, pass, view.instruction.id, file);
      }
      const request: LinkActionRequest =
        chosen === 'ask_question' || chosen === 'respond' ? { action: chosen, text: text.trim() } : { action: chosen, ...(text.trim() ? { note: text.trim() } : {}) };
      await act.mutateAsync(request);
      setDone(CHOICES[chosen].done);
      setChosen(null);
      setFiles([]);
      setText('');
    } catch (error) {
      // The pass ran out: ask for a new code instead of leaving the person stuck.
      if (needsNewCode(error)) {
        forgetPass(token);
        setPass(null);
      }
      setProblem(linkErrorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  const needsText = chosen === 'ask_question' || chosen === 'respond';
  const field = 'w-full rounded-md border border-border bg-background p-2 text-sm';
  return (
    <section aria-label="What you can do" className="space-y-3">
      <div className="pcpc-eyebrow">What you can do</div>
      {done && <p role="status" className="rounded-md border border-border bg-sunken/40 p-3 text-sm">{done}</p>}

      {!pass ? (
        <div className="space-y-2 rounded-md border border-border p-3">
          <p className="text-sm">To act on this instruction we first confirm it is you. We email a 6-digit code to your own address.</p>
          {sentTo === null ? (
            <button type="button" className="pcpc-btn pcpc-btn-primary min-h-11" disabled={sendCode.isPending} onClick={() => void requestCode()}>
              {sendCode.isPending ? 'Sending the code…' : "Confirm it's you"}
            </button>
          ) : (
            <div className="space-y-2">
              <p role="status" className="text-sm">{`We sent a code to ${sentTo}. It works for 10 minutes.`}</p>
              <label htmlFor={codeId} className="block text-sm font-semibold">6-digit code</label>
              <input id={codeId} className={`${field} max-w-48 tracking-widest`} inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, ''))} />
              <div className="flex flex-wrap gap-2">
                <button type="button" className="pcpc-btn pcpc-btn-primary min-h-11" disabled={code.length !== 6 || verify.isPending} onClick={() => void checkCode()}>
                  {verify.isPending ? 'Checking…' : 'Check code'}
                </button>
                <button type="button" className="pcpc-btn pcpc-btn-secondary min-h-11" disabled={sendCode.isPending} onClick={() => void requestCode()}>
                  Send a new code
                </button>
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          <p className="text-xs text-muted-foreground">You are confirmed for the next hour on this device.</p>
          {chosen === null ? (
            <div className="flex flex-wrap gap-2">
              {actions.available.map((action) => (
                <button key={action} type="button" className="pcpc-btn pcpc-btn-secondary min-h-11" onClick={() => choose(action)}>
                  {CHOICES[action].button}
                </button>
              ))}
            </div>
          ) : (
            <div className="space-y-3 rounded-md border border-border p-3">
              <h2 className="text-base font-bold">{CHOICES[chosen].title}</h2>
              {CHOICES[chosen].confirm && <p className="text-sm">{CHOICES[chosen].confirm}</p>}
              {(needsText || chosen === 'submit_work' || chosen === 'acknowledge' || chosen === 'start_work') && (
                <div className="space-y-1">
                  <label htmlFor={textId} className="block text-sm font-semibold">
                    {needsText ? (chosen === 'ask_question' ? 'Your question' : 'Your note') : 'A note for PLENG (optional)'}
                  </label>
                  <textarea id={textId} className={`${field} min-h-24`} value={text} maxLength={5000} onChange={(event) => setText(event.target.value)} />
                </div>
              )}
              {chosen === 'submit_work' && <EvidencePicker label="Photos or files of the finished work" files={files} onChange={setFiles} />}
              <div className="flex flex-wrap gap-2">
                <button type="button" className="pcpc-btn pcpc-btn-primary min-h-11" disabled={busy || (needsText && text.trim().length === 0)} onClick={() => void submit()}>
                  {busy ? 'Sending…' : chosen === 'acknowledge' ? 'Yes, acknowledge' : chosen === 'start_work' ? 'Yes, work has started' : 'Send'}
                </button>
                <button type="button" className="pcpc-btn pcpc-btn-secondary min-h-11" disabled={busy} onClick={() => setChosen(null)}>
                  Cancel
                </button>
              </div>
            </div>
          )}
        </div>
      )}
      {problem && <p role="alert" className="text-sm font-semibold">{problem}</p>}
    </section>
  );
}
