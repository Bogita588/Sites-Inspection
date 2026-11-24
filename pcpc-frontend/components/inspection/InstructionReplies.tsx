'use client';

import { useState } from 'react';

import { useReplies, useReplyActions } from '@/lib/queries';
import { useSave } from '@/lib/use-save';
import type { ApiReply, ReplyDecision, ReplyStatus, ReplyType } from '@/types/api';

const TYPE_LABEL: Record<ReplyType, string> = { revision: 'The instruction needs a revision', information: 'I need more information', cost_change: 'The cost will change', time_change: 'I need more time' };
const TYPE_SHORT: Record<ReplyType, string> = { revision: 'Revision needed', information: 'More information', cost_change: 'Cost will change', time_change: 'More time needed' };
const STATUS_LABEL: Record<ReplyStatus, string> = { pending: 'Waiting for an answer', accepted: 'Accepted', declined: 'Declined', needs_info: 'Needs more information' };
const STATUS_STYLE: Record<ReplyStatus, string> = { pending: 'text-muted-foreground', accepted: 'text-success', declined: 'text-danger', needs_info: 'text-warning' };
const DECISION_WORD: Record<ReplyDecision, string> = { accepted: 'accepted', declined: 'declined', needs_info: 'asked for more information' };

/** Statuses in which a reply can still be made: after the contractor has acknowledged, until the instruction is closed. */
export const REPLYABLE: readonly string[] = ['acknowledged', 'in_progress', 'submitted_for_verification', 'site_verified', 'reopened', 'paused', 'on_hold'];

/**
 * The contractor's replies on an acknowledged instruction (a revision, more information, a change of cost or of time), who each is
 * directed to, and what they decided. The contractor writes; the people it is directed to, and the project manager, answer.
 */
export function InstructionReplies({ projectId, instructionId, status, canReply }: { projectId: string; instructionId: string; status: string; canReply: boolean }) {
  const replies = useReplies(projectId, instructionId);
  const list = replies.data ?? [];
  const mayReply = canReply && REPLYABLE.includes(status);
  if (replies.isPending || (list.length === 0 && !mayReply)) return null;

  return (
    <section aria-label="Replies" className="space-y-3">
      <div className="pcpc-eyebrow">{`Replies (${list.length})`}</div>
      {list.length === 0 && <p className="text-xs text-muted-foreground">No replies yet.</p>}
      <ul className="space-y-2">
        {list.map((reply) => (
          <ReplyCard key={reply.id} reply={reply} projectId={projectId} instructionId={instructionId} />
        ))}
      </ul>
      {mayReply && <ReplyForm projectId={projectId} instructionId={instructionId} />}
    </section>
  );
}

function ReplyCard({ reply, projectId, instructionId }: { reply: ApiReply; projectId: string; instructionId: string }) {
  const save = useSave();
  const { decide } = useReplyActions(projectId);
  const [note, setNote] = useState('');
  const [problem, setProblem] = useState<string | null>(null);

  async function answer(decision: ReplyDecision) {
    if (decision !== 'accepted' && note.trim().length < 3) return setProblem('Say why, or what is needed.');
    setProblem(null);
    try {
      await save(async () => void (await decide.mutateAsync({ instructionId, replyId: reply.id, decision, ...(note.trim() ? { note: note.trim() } : {}) })), 'Answer saved.');
      setNote('');
    } catch {
      // The reason was shown.
    }
  }

  return (
    <li className="rounded-lg border border-border p-3 text-sm" aria-label={TYPE_SHORT[reply.type]}>
      <p className="flex flex-wrap items-center gap-x-2">
        <span className="font-bold">{TYPE_SHORT[reply.type]}</span>
        {reply.amount !== null && <span>{`Amount: ${Number(reply.amount).toLocaleString('en-KE', { minimumFractionDigits: 2 })}`}</span>}
        {reply.newDueDate && <span>{`New date: ${reply.newDueDate}`}</span>}
        <span className={`ml-auto text-xs font-bold ${STATUS_STYLE[reply.status]}`}>{STATUS_LABEL[reply.status]}</span>
      </p>
      <p className="mt-1 whitespace-pre-wrap">{reply.body}</p>
      <p className="mt-1 text-xs text-muted-foreground">{`${reply.authorName} · ${new Date(reply.createdAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}`}</p>
      {reply.reviewers.length > 0 && (
        <ul className="mt-2 space-y-0.5 border-t border-border pt-2 text-xs">
          {reply.reviewers.map((reviewer) => (
            <li key={reviewer.userId}>
              <span className="font-bold">{reviewer.fullName}</span>
              {reviewer.required && <span className="text-muted-foreground"> (must agree)</span>}
              {reviewer.decision ? ` ${DECISION_WORD[reviewer.decision]}${reviewer.note ? `: ${reviewer.note}` : ''}` : <span className="text-muted-foreground"> has not answered yet</span>}
            </li>
          ))}
        </ul>
      )}
      {reply.canDecide && (
        <div className="mt-2 space-y-2 border-t border-border pt-2">
          <label htmlFor={`answer-${reply.id}`} className="pcpc-eyebrow">Your answer</label>
          <textarea id={`answer-${reply.id}`} className="pcpc-input min-h-16" value={note} onChange={(event) => setNote(event.target.value)} placeholder="Optional when you accept. Say why, or what is needed, otherwise." />
          {problem && <p role="alert" className="text-xs text-danger">{problem}</p>}
          <div className="flex flex-wrap gap-2">
            <button type="button" className="pcpc-btn pcpc-btn-primary min-h-11 text-xs" onClick={() => void answer('accepted')}>Accept</button>
            <button type="button" className="pcpc-btn pcpc-btn-secondary min-h-11 text-xs" onClick={() => void answer('needs_info')}>Need more information</button>
            <button type="button" className="pcpc-btn pcpc-btn-danger min-h-11 text-xs" onClick={() => void answer('declined')}>Decline</button>
          </div>
        </div>
      )}
    </li>
  );
}

function ReplyForm({ projectId, instructionId }: { projectId: string; instructionId: string }) {
  const save = useSave();
  const { add } = useReplyActions(projectId);
  const [type, setType] = useState<ReplyType>('revision');
  const [body, setBody] = useState('');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState('');
  const [problem, setProblem] = useState<string | null>(null);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (body.trim().length < 3) return setProblem('Say what you want to tell PLENG.');
    if (type === 'cost_change' && !(Number(amount) !== 0 && Number.isFinite(Number(amount)))) return setProblem('Give the amount of the change.');
    if (type === 'time_change' && !date) return setProblem('Give the date the work would finish.');
    setProblem(null);
    try {
      await save(
        async () => void (await add.mutateAsync({ instructionId, type, body: body.trim(), ...(type === 'cost_change' ? { amount: Number(amount) } : {}), ...(type === 'time_change' ? { newDueDate: date } : {}) })),
        'Reply sent.',
      );
      setBody('');
      setAmount('');
      setDate('');
    } catch {
      // The reason was shown.
    }
  }

  return (
    <form noValidate onSubmit={submit} className="space-y-2 rounded-lg border border-border bg-sunken/40 p-3" aria-label="Reply to PLENG">
      <div>
        <label htmlFor={`reply-type-${instructionId}`} className="pcpc-eyebrow">1. What is it about?</label>
        <select id={`reply-type-${instructionId}`} className="pcpc-input mt-1 min-h-11" value={type} onChange={(event) => setType(event.target.value as ReplyType)}>
          {(Object.keys(TYPE_LABEL) as ReplyType[]).map((value) => (
            <option key={value} value={value}>{TYPE_LABEL[value]}</option>
          ))}
        </select>
      </div>
      {type === 'cost_change' && (
        <div>
          <label htmlFor={`reply-amount-${instructionId}`} className="pcpc-eyebrow">2. By how much will it change? (use a minus for a saving)</label>
          <input id={`reply-amount-${instructionId}`} inputMode="decimal" className="pcpc-input mt-1 min-h-11" value={amount} onChange={(event) => setAmount(event.target.value)} />
        </div>
      )}
      {type === 'time_change' && (
        <div>
          <label htmlFor={`reply-date-${instructionId}`} className="pcpc-eyebrow">2. When would the work finish?</label>
          <input id={`reply-date-${instructionId}`} type="date" className="pcpc-input mt-1 min-h-11" value={date} onChange={(event) => setDate(event.target.value)} />
        </div>
      )}
      <div>
        <label htmlFor={`reply-body-${instructionId}`} className="pcpc-eyebrow">{type === 'cost_change' || type === 'time_change' ? '3. Why?' : '2. Tell PLENG'}</label>
        <textarea id={`reply-body-${instructionId}`} className="pcpc-input mt-1 min-h-20" value={body} onChange={(event) => setBody(event.target.value)} />
      </div>
      {problem && <p role="alert" className="text-xs text-danger">{problem}</p>}
      <button type="submit" disabled={add.isPending} className="pcpc-btn pcpc-btn-primary min-h-11 disabled:opacity-60">Send reply</button>
    </form>
  );
}
