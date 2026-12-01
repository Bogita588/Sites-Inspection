'use client';

import { useId, useState } from 'react';

import { Badge } from '@/components/ui/Badge';
import { FileAdder } from '@/components/guest/FileAdder';
import { BrandMark } from '@/components/ui/Brand';
import { Spinner } from '@/components/ui/Spinner';
import { forgetPass, linkErrorMessage, needsNewCode, readStoredPass, storePass } from '@/lib/email-links';
import { formatDate } from '@/lib/format';
import { useGuestAction, useGuestPage, useGuestFile, useSendGuestCode, useVerifyGuestCode } from '@/lib/guest-pages';
import type { GuestFileTarget } from '@/lib/guest-pages';
import type { ApiGuestSuggestion, ApiGuestView } from '@/types/api';

type Valid = Extract<ApiGuestView, { state: 'valid' }>;

const SUGGESTION_WORDS: Record<string, { label: string; tone: 'info' | 'success' | 'warning' | undefined }> = {
  submitted: { label: 'Waiting for a decision', tone: 'info' },
  accepted: { label: 'Approved', tone: 'success' },
  declined: { label: 'Closed, no instruction', tone: undefined },
  noted: { label: 'Noted', tone: undefined },
};

const WORK_DONE_STATUSES = ['submitted_for_verification', 'site_verified', 'completed'];

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-dvh bg-background text-foreground">
      <header className="border-b border-border bg-card">
        <div className="mx-auto flex max-w-3xl items-center gap-3 px-4 py-3">
          <BrandMark className="size-9" />
          <span className="text-base font-bold">Pleng Project Control</span>
        </div>
      </header>
      <main className="mx-auto max-w-3xl space-y-8 px-4 py-8">{children}</main>
    </div>
  );
}

/** Step one for anyone who wants to reply: a code to their own email proves it is them. Reading and downloading need nothing. */
function ConfirmYou({ token, onConfirmed }: { token: string; onConfirmed: (pass: string) => void }) {
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [devCode, setDevCode] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const codeId = useId();
  const sendCode = useSendGuestCode(token);
  const verify = useVerifyGuestCode(token);

  async function request(): Promise<void> {
    setProblem(null);
    try {
      const sent = await sendCode.mutateAsync();
      setSentTo(sent.sentTo);
      // Only the local development server sends this back (no mail service is set up there); a real server never does.
      setDevCode(sent.devCode ?? null);
      setCode(sent.devCode ?? '');
    } catch (error) {
      setProblem(linkErrorMessage(error));
    }
  }
  async function check(): Promise<void> {
    setProblem(null);
    try {
      const result = await verify.mutateAsync(code.trim());
      storePass(token, result.pass, result.expiresAt);
      onConfirmed(result.pass);
    } catch (error) {
      setProblem(linkErrorMessage(error));
    }
  }

  return (
    <section aria-label="Confirm it is you" className="pcpc-card space-y-3 p-5">
      <h2>Confirm it is you</h2>
      <p className="text-base">To reply or report work, we first email a 6-digit code to your own address. You only need to do this once an hour.</p>
      {sentTo === null ? (
        <button type="button" className="pcpc-btn pcpc-btn-primary" disabled={sendCode.isPending} onClick={() => void request()}>
          {sendCode.isPending ? 'Sending the code…' : 'Email me a code'}
        </button>
      ) : (
        <div className="space-y-3">
          <p role="status" className="text-base">{`We sent a code to ${sentTo}. It works for 10 minutes.`}</p>
          {devCode && <p className="rounded-md bg-warning-soft px-3 py-2 text-sm font-semibold text-warning">{`Local development: no email service is set up, so your code is ${devCode} (filled in below).`}</p>}
          <label htmlFor={codeId} className="block text-base font-semibold">6-digit code</label>
          <input id={codeId} className="pcpc-input max-w-48 text-lg tracking-widest" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, ''))} />
          <div className="flex flex-wrap gap-2">
            <button type="button" className="pcpc-btn pcpc-btn-primary" disabled={code.length !== 6 || verify.isPending} onClick={() => void check()}>
              {verify.isPending ? 'Checking…' : 'Check code'}
            </button>
            <button type="button" className="pcpc-btn pcpc-btn-secondary" disabled={sendCode.isPending} onClick={() => void request()}>
              Send a new code
            </button>
          </div>
        </div>
      )}
      {problem && <p role="alert" className="text-base font-semibold text-danger">{problem}</p>}
    </section>
  );
}

type Act = 'report_done' | 'verify' | 'send_back';
const NOTE_LABEL: Record<Act, string> = { report_done: 'What was done?', verify: 'What did you check on site?', send_back: 'What must be corrected?' };
const NOTE_SEND: Record<Act, string> = { report_done: '✓ Submit as done', verify: '✓ Verified on site', send_back: 'Send back to the contractor' };
const THREAD_WORDS: Record<string, string> = { response: 'Reply', clarification_request: 'Question', clarification_reply: 'Answer', decline: 'Declined' };

type Thread = Valid['instructions'][number]['thread'];

/** The conversation on one instruction: what the contractor sent, and PLENG's answers. */
function ThreadList({ items }: { items: Thread }) {
  if (items.length === 0) return null;
  return (
    <ul aria-label="Replies" className="mt-4 space-y-2">
      {items.map((item) => (
        <li key={item.id} className={`rounded-md border px-3 py-2 text-base ${item.fromYou ? 'border-border bg-sunken' : 'border-primary/30 bg-card'}`}>
          <p className="text-sm font-semibold text-muted-foreground">{`${item.fromYou ? 'You' : 'PLENG'} · ${THREAD_WORDS[item.kind] ?? 'Message'} · ${formatDate(item.createdAt)}`}</p>
          <p className="whitespace-pre-wrap">{item.body}</p>
        </li>
      ))}
    </ul>
  );
}

function InstructionCard({
  view,
  instruction,
  pass,
  onAct,
  onFile,
  onReply,
}: {
  view: Valid;
  instruction: Valid['instructions'][number];
  pass: string | null;
  onAct: (request: { action: Act; instructionId: string; note: string }) => Promise<void>;
  onFile: (instructionId: string, file: File) => Promise<void>;
  onReply: (request: { instructionId: string; kind: 'response' | 'question'; text: string }) => Promise<void>;
}) {
  const [open, setOpen] = useState<Act | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [replying, setReplying] = useState(false);
  const [replyKind, setReplyKind] = useState<'response' | 'question'>('response');
  const [replyText, setReplyText] = useState('');
  const noteId = useId();
  const replyId = useId();
  const isClerk = view.audience === 'clerk';
  const canReport = view.audience === 'contractor' && instruction.actions.includes('report_done');
  const canCheck = isClerk && instruction.actions.includes('verify');
  const canAddFiles = instruction.actions.includes('add_file') || instruction.actions.includes('add_photo');
  const canReply = instruction.actions.includes('reply');
  const reported = WORK_DONE_STATUSES.includes(instruction.status);

  async function send(): Promise<void> {
    if (!open) return;
    setBusy(true);
    try {
      await onAct({ action: open, instructionId: instruction.id, note: note.trim() });
      setOpen(null);
      setNote('');
    } finally {
      setBusy(false);
    }
  }
  async function sendReply(): Promise<void> {
    setBusy(true);
    try {
      await onReply({ instructionId: instruction.id, kind: replyKind, text: replyText.trim() });
      setReplying(false);
      setReplyText('');
    } finally {
      setBusy(false);
    }
  }
  const minimum = open === 'report_done' ? 3 : 5;
  const filesLine = instruction.photoCount === 0 ? (canCheck ? 'A photo is needed before you can verify.' : 'Photos and documents are optional.') : `${instruction.photoCount} ${instruction.photoCount === 1 ? 'file' : 'files'} sent for this instruction.`;

  return (
    <li className="rounded-lg border border-border border-l-4 border-l-primary bg-card p-5 shadow-xs">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-mono text-sm text-muted-foreground">{instruction.reference}</span>
        <Badge tone={reported ? 'success' : 'warning'}>{instruction.statusLabel}</Badge>
        {instruction.dueDate && <span className="text-sm text-muted-foreground">{`Due ${formatDate(instruction.dueDate)}`}</span>}
      </div>
      <h3 className="mt-2">{instruction.title}</h3>
      <p className="mt-1 whitespace-pre-wrap text-base">{instruction.body}</p>

      {reported && !canCheck && <p role="status" className="mt-3 rounded-md bg-success-soft px-3 py-2 text-base font-semibold text-success">{isClerk ? 'Checked. The project manager closes it.' : 'Work reported done. PLENG will check it.'}</p>}

      <ThreadList items={instruction.thread} />

      {canCheck && !open && (
        <p className="mt-4 text-base font-semibold">The contractor says this is done. Check it on site.</p>
      )}

      {canAddFiles && (
        <div className="mt-4">
          <FileAdder label={canCheck ? 'Add a photo of the work' : 'Add photos or documents'} hint={pass ? filesLine : 'Confirm it is you above first.'} disabled={!pass} onFile={(file) => onFile(instruction.id, file)} />
        </div>
      )}

      {canReport && !open && (
        <div className="mt-4">
          <button type="button" className="pcpc-btn pcpc-btn-success" disabled={!pass} onClick={() => setOpen('report_done')}>
            ✓ Mark as done
          </button>
        </div>
      )}

      {canCheck && !open && (
        <div className="mt-4 flex flex-wrap gap-2">
          <button type="button" className="pcpc-btn pcpc-btn-success" disabled={!pass || instruction.photoCount < 1} onClick={() => setOpen('verify')}>✓ Verified on site</button>
          <button type="button" className="pcpc-btn pcpc-btn-danger" disabled={!pass} onClick={() => setOpen('send_back')}>Not fixed, send back</button>
        </div>
      )}

      {open && (
        <div className="mt-4 space-y-3 rounded-md bg-sunken p-4">
          <label htmlFor={noteId} className="block text-base font-semibold">{NOTE_LABEL[open]}</label>
          <textarea id={noteId} className="pcpc-input min-h-24 py-2" value={note} maxLength={2000} onChange={(event) => setNote(event.target.value)} />
          <div className="flex flex-wrap gap-2">
            <button type="button" className={`pcpc-btn ${open === 'send_back' ? 'pcpc-btn-danger' : 'pcpc-btn-success'}`} disabled={busy || note.trim().length < minimum} onClick={() => void send()}>
              {busy ? 'Sending…' : NOTE_SEND[open]}
            </button>
            <button type="button" className="pcpc-btn pcpc-btn-secondary" disabled={busy} onClick={() => setOpen(null)}>Cancel</button>
          </div>
        </div>
      )}

      {canReply && !replying && (
        <div className="mt-4">
          <button type="button" className="pcpc-btn pcpc-btn-ghost" disabled={!pass} onClick={() => setReplying(true)}>Reply or ask a question</button>
        </div>
      )}
      {canReply && replying && (
        <div className="mt-4 space-y-3 rounded-md bg-sunken p-4">
          <fieldset className="flex flex-wrap gap-4">
            <legend className="sr-only">What are you sending?</legend>
            <label className="flex items-center gap-2 text-base"><input type="radio" name={`${replyId}-kind`} checked={replyKind === 'response'} onChange={() => setReplyKind('response')} />A reply or update</label>
            <label className="flex items-center gap-2 text-base"><input type="radio" name={`${replyId}-kind`} checked={replyKind === 'question'} onChange={() => setReplyKind('question')} />A question for PLENG</label>
          </fieldset>
          <label htmlFor={replyId} className="block text-base font-semibold">{replyKind === 'question' ? 'Your question' : 'Your reply'}</label>
          <textarea id={replyId} className="pcpc-input min-h-24 py-2" value={replyText} maxLength={5000} onChange={(event) => setReplyText(event.target.value)} />
          <div className="flex flex-wrap gap-2">
            <button type="button" className="pcpc-btn pcpc-btn-primary" disabled={busy || replyText.trim().length < 3} onClick={() => void sendReply()}>{busy ? 'Sending…' : 'Send to PLENG'}</button>
            <button type="button" className="pcpc-btn pcpc-btn-secondary" disabled={busy} onClick={() => setReplying(false)}>Cancel</button>
          </div>
        </div>
      )}
    </li>
  );
}

function SuggestionRow({ suggestion, attach }: { suggestion: ApiGuestSuggestion; attach?: { enabled: boolean; onFile: (suggestionId: string, file: File) => Promise<void> } }) {
  const words = SUGGESTION_WORDS[suggestion.status] ?? { label: suggestion.status, tone: undefined };
  return (
    <li className="rounded-lg border border-border border-l-4 border-l-teal-600 bg-card p-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-mono text-sm text-muted-foreground">{suggestion.reference}</span>
        <Badge {...(words.tone ? { tone: words.tone } : {})}>{words.label}</Badge>
      </div>
      <p className="mt-2 whitespace-pre-wrap text-base">{suggestion.description}</p>
      {suggestion.decisionReason && <p className="mt-1 text-sm text-muted-foreground">{suggestion.decisionReason}</p>}
      {attach && suggestion.status === 'submitted' && (
        <div className="mt-3">
          <FileAdder disabled={!attach.enabled} onFile={(file) => attach.onFile(suggestion.id, file)} />
        </div>
      )}
    </li>
  );
}

function Suggest({ pass, onSend, onFile }: { pass: string | null; onSend: (request: { description: string; locationText?: string }) => Promise<string | undefined>; onFile: (suggestionId: string, file: File) => Promise<void> }) {
  const [text, setText] = useState('');
  const [place, setPlace] = useState('');
  const [busy, setBusy] = useState(false);
  const [sentId, setSentId] = useState<string | null>(null);
  const textId = useId();
  const placeId = useId();

  async function send(): Promise<void> {
    setBusy(true);
    try {
      const id = await onSend({ description: text.trim(), ...(place.trim() ? { locationText: place.trim() } : {}) });
      setText('');
      setPlace('');
      setSentId(id ?? null);
    } finally {
      setBusy(false);
    }
  }

  if (sentId) {
    return (
      <div className="pcpc-card space-y-3 p-5">
        <p className="text-base font-semibold">Your suggestion was sent. Do you want to add photos or documents to it?</p>
        <FileAdder disabled={!pass} onFile={(file) => onFile(sentId, file)} />
        <button type="button" className="pcpc-btn pcpc-btn-primary" onClick={() => setSentId(null)}>Finished</button>
      </div>
    );
  }
  return (
    <div className="pcpc-card space-y-3 p-5">
      <label htmlFor={textId} className="block text-base font-semibold">Your suggestion</label>
      <textarea id={textId} className="pcpc-input min-h-28 py-2" placeholder="Write what you would like PLENG to consider" value={text} maxLength={5000} disabled={!pass} onChange={(event) => setText(event.target.value)} />
      <label htmlFor={placeId} className="block text-base font-semibold">Where on the site? <span className="font-normal text-muted-foreground">(optional)</span></label>
      <input id={placeId} className="pcpc-input" value={place} maxLength={500} disabled={!pass} onChange={(event) => setPlace(event.target.value)} />
      <button type="button" className="pcpc-btn pcpc-btn-primary" disabled={!pass || busy || text.trim().length < 3} onClick={() => void send()}>
        {busy ? 'Sending…' : 'Send to PLENG'}
      </button>
      {!pass && <p className="text-sm text-muted-foreground">Confirm it is you above first.</p>}
    </div>
  );
}

function ValidPage({ view, token }: { view: Valid; token: string }) {
  const [pass, setPass] = useState<string | null>(() => (typeof window === 'undefined' ? null : readStoredPass(token)));
  const [message, setMessage] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const act = useGuestAction(token, pass ?? '');
  const addFile = useGuestFile(token, pass ?? '');

  async function run(request: Parameters<typeof act.mutateAsync>[0], thanks: string) {
    setProblem(null);
    setMessage(null);
    try {
      const result = await act.mutateAsync(request);
      setMessage(thanks);
      return result;
    } catch (error) {
      // The pass ran out: ask for a new code instead of leaving the person stuck.
      if (needsNewCode(error)) {
        forgetPass(token);
        setPass(null);
      }
      setProblem(linkErrorMessage(error));
      throw error;
    }
  }

  const isContractor = view.audience === 'contractor';
  const isClerk = view.audience === 'clerk';
  const worksOnInstructions = isContractor || isClerk;
  const WORDS: Record<string, string> = { report_done: 'Reported done', verify: 'Verified on site', send_back: 'Sent back to the contractor' };
  const onAct = (instruction: Valid['instructions'][number]) => async (request: { action: 'report_done' | 'verify' | 'send_back'; instructionId: string; note: string }): Promise<void> => {
    await run(request, `${WORDS[request.action]}: ${instruction.reference}. ${request.action === 'report_done' ? 'PLENG will check it.' : 'The project manager has been told.'}`);
  };
  const onReply = (instruction: Valid['instructions'][number]) => async (request: { instructionId: string; kind: 'response' | 'question'; text: string }): Promise<void> => {
    await run({ action: 'reply', ...request }, `${request.kind === 'question' ? 'Your question was sent' : 'Your reply was sent'} to PLENG: ${instruction.reference}.`);
  };
  const sendFile = async (target: GuestFileTarget, file: File): Promise<void> => {
    try {
      await addFile.mutateAsync({ target, file });
    } catch (error) {
      // The pass ran out: ask for a new code instead of leaving the person stuck.
      if (needsNewCode(error)) {
        forgetPass(token);
        setPass(null);
      }
      throw error;
    }
  };
  const onInstructionFile = (instructionId: string, file: File): Promise<void> => sendFile({ instructionId }, file);
  const onSuggestionFile = (suggestionId: string, file: File): Promise<void> => sendFile({ suggestionId }, file);
  // The clerk sees the work waiting for their check first.
  const ordered = isClerk ? [...view.instructions].sort((x, y) => Number(y.actions.includes('verify')) - Number(x.actions.includes('verify'))) : view.instructions;
  return (
    <Shell>
      <div className="space-y-2">
        <p className="text-base text-muted-foreground">{`Hello ${view.contactName}`}</p>
        <h1>{view.inspection.purpose}</h1>
        <p className="text-base text-muted-foreground">{`${view.project.name} · ${view.inspection.reference}`}</p>
        <div className="flex flex-wrap items-center gap-3 pt-2">
          <a className="pcpc-btn pcpc-btn-primary" href={`/api/v1/guest/${encodeURIComponent(token)}/pdf`} download>Download the inspection report (PDF)</a>
          <span className="text-sm text-muted-foreground">{`This page works until ${formatDate(view.expiresAt)}`}</span>
        </div>
      </div>

      {message && <p role="status" className="rounded-md bg-success-soft px-4 py-3 text-base font-semibold text-success">{message}</p>}
      {problem && <p role="alert" className="rounded-md bg-danger-soft px-4 py-3 text-base font-semibold text-danger">{problem}</p>}

      {!pass && <ConfirmYou token={token} onConfirmed={setPass} />}
      {pass && <p className="text-sm text-muted-foreground">You are confirmed for the next hour on this device.</p>}

      {worksOnInstructions && (
        <section aria-label="Instructions" className="space-y-3">
          <h2>{isClerk ? 'Work to check on site' : 'Instructions for you'}</h2>
          {view.instructions.length === 0 ? (
            <p className="text-base text-muted-foreground">There are no instructions for you on this inspection.</p>
          ) : (
            <ul className="space-y-4">
              {ordered.map((instruction) => (
                <InstructionCard key={instruction.id} view={view} instruction={instruction} pass={pass} onAct={onAct(instruction)} onFile={onInstructionFile} onReply={onReply(instruction)} />
              ))}
            </ul>
          )}
        </section>
      )}

      {!worksOnInstructions && view.instructions.length > 0 && (
        <section aria-label="Instructions" className="space-y-3">
          <h2>Instructions on this inspection</h2>
          <ul className="space-y-4">
            {view.instructions.map((instruction) => (
              <InstructionCard key={instruction.id} view={view} instruction={instruction} pass={pass} onAct={() => Promise.resolve()} onFile={() => Promise.resolve()} onReply={() => Promise.resolve()} />
            ))}
          </ul>
        </section>
      )}

      <section aria-label="Suggestions" className="space-y-4">
        <h2>Send a suggestion</h2>
        <Suggest pass={pass} onSend={async (request) => (await run({ action: 'suggest', ...request }, 'Your suggestion was sent to PLENG. You will see it here once it is decided.')).id} onFile={onSuggestionFile} />
        {view.yourSuggestions.length > 0 && (
          <div className="space-y-3">
            <h3>Your suggestions</h3>
            <ul className="space-y-3">{view.yourSuggestions.map((suggestion) => <SuggestionRow key={suggestion.id} suggestion={suggestion} attach={{ enabled: Boolean(pass), onFile: onSuggestionFile }} />)}</ul>
          </div>
        )}
        {view.suggestions.length > 0 && (
          <div className="space-y-3">
            <h3>Other suggestions on this inspection</h3>
            <ul className="space-y-3">{view.suggestions.map((suggestion) => <SuggestionRow key={suggestion.id} suggestion={suggestion} />)}</ul>
          </div>
        )}
      </section>

      <p className="border-t border-border pt-4 text-sm text-muted-foreground">This page is for you alone, so please do not forward it. For anything else, contact your PLENG project manager.</p>
    </Shell>
  );
}

export function GuestPage({ token }: { token: string }) {
  const page = useGuestPage(token);
  if (page.isPending) {
    return (
      <Shell>
        <p role="status" className="flex items-center gap-2 text-base">
          <Spinner />
          Opening your page…
        </p>
      </Shell>
    );
  }
  if (page.isError) {
    return (
      <Shell>
        <h1>We could not open this page</h1>
        <p className="text-base text-muted-foreground">Check your connection and try again.</p>
        <button type="button" className="pcpc-btn pcpc-btn-primary" onClick={() => void page.refetch()}>Try again</button>
      </Shell>
    );
  }
  const view = page.data;
  if (view.state === 'valid') return <ValidPage view={view} token={token} />;
  if (view.state === 'invalid') {
    return (
      <Shell>
        <h1>This link is not valid</h1>
        <p className="text-base text-muted-foreground">Check that you copied the whole link. If it still does not open, ask your PLENG project manager to send it again.</p>
      </Shell>
    );
  }
  return (
    <Shell>
      <h1>{view.state === 'expired' ? 'This page has expired' : 'This page was withdrawn'}</h1>
      <p className="text-base text-muted-foreground">
        {view.state === 'expired' ? `The page for ${view.projectName} has passed its date.` : `The project manager of ${view.projectName} has withdrawn this page.`} Ask your PLENG project manager for a new one.
      </p>
    </Shell>
  );
}
