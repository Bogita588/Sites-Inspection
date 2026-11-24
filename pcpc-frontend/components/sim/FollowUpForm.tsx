'use client';

import { useState } from 'react';

import { InstructionEvidence } from '@/components/inspection/InstructionEvidence';
import { Icon } from '@/components/ui/Icon';
import { INSTRUCTION_STATUS_LABEL } from '@/lib/format';
import { useFollowup, useSaveFollowup } from '@/lib/queries';
import { useSave } from '@/lib/use-save';
import type { ApiFollowup, FollowupStatus } from '@/types/api';

const STATUS_WORDS: Record<FollowupStatus, string> = { done: 'Done', partly: 'Partly done', not_started: 'Not started', blocked: 'Blocked' };
const STATUSES = Object.keys(STATUS_WORDS) as FollowupStatus[];

type Row = ApiFollowup['rows'][number];

/**
 * The follow-up on instructions from earlier visits. Each row goes in the order the work is done on site: how the work stands, what was
 * seen, the photographs, then save. Once the inspection is closed this is its report and cannot be changed.
 */
export function FollowUpForm({ projectId, visitId, currentUserId }: { projectId: string; visitId: string; currentUserId?: string }) {
  const followup = useFollowup(projectId, visitId);
  if (followup.isPending || followup.isError || !followup.data || followup.data.rows.length === 0) return null;
  const { rows, canFill, fillerRole, visitStatus } = followup.data;
  const filled = rows.filter((row) => row.line).length;
  const closed = visitStatus !== 'open';

  return (
    <section role="region" aria-label="Follow-up on earlier instructions" className="pcpc-card space-y-3 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-bold">{closed ? 'Follow-up report' : 'Follow-up on earlier instructions'}</h2>
        <span className="text-xs text-muted-foreground">{`${filled} of ${rows.length} done`}</span>
      </div>
      {!closed && (
        <p className="text-xs text-muted-foreground">
          {canFill
            ? fillerRole === 'contractor'
              ? 'This project has no clerk of works, so you report how each earlier instruction stands. It is marked as reported by the contractor until PLENG confirms it on site.'
              : 'Say how each earlier instruction stands, what you saw, and attach your photographs. Every one needs an answer before this inspection can be closed. "Done" verifies it on site.'
            : 'The clerk of works fills this in. The inspection cannot be closed until every earlier instruction has an answer.'}
        </p>
      )}
      <ul className="space-y-3">
        {rows.map((row) => (
          <FollowUpRow key={row.instruction.id} row={row} projectId={projectId} visitId={visitId} canFill={canFill} fillerRole={fillerRole} currentUserId={currentUserId} />
        ))}
      </ul>
    </section>
  );
}

function FollowUpRow({ row, projectId, visitId, canFill, fillerRole, currentUserId }: { row: Row; projectId: string; visitId: string; canFill: boolean; fillerRole: ApiFollowup['fillerRole']; currentUserId?: string }) {
  const { instruction, line } = row;
  const save = useSave();
  const saveLine = useSaveFollowup(projectId);
  const [status, setStatus] = useState<FollowupStatus | ''>(line?.status ?? '');
  const [note, setNote] = useState(line?.note ?? '');
  const [photos, setPhotos] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!status) return setProblem('Choose how the work stands.');
    if (note.trim().length < 3) return setProblem('Say what you saw.');
    setProblem(null);
    try {
      await save(async () => void (await saveLine.mutateAsync({ visitId, instructionId: instruction.id, status, note: note.trim() })), status === 'done' && fillerRole === 'clerk_of_works' ? 'Verified on site.' : 'Follow-up saved.');
    } catch {
      // The reason was shown.
    }
  }

  return (
    <li className="rounded-lg border border-border p-3" aria-label={instruction.reference}>
      <p className="text-sm">
        <span className="font-bold">{instruction.reference}</span> {instruction.title}
        <span className="ml-2 text-xs text-muted-foreground">{INSTRUCTION_STATUS_LABEL[instruction.status]}</span>
      </p>
      {!canFill ? (
        line ? (
          <p className="mt-1 text-xs">
            <span className="font-bold">{STATUS_WORDS[line.status]}.</span> {line.note}
            <span className="text-muted-foreground">{` (${line.filledByName}${line.reportedByContractor ? ', reported by the contractor' : ''})`}</span>
          </p>
        ) : (
          <p className="mt-1 text-xs text-muted-foreground">Not yet looked at.</p>
        )
      ) : (
        <form noValidate onSubmit={submit} className="mt-2 space-y-3">
          <fieldset>
            <legend className="pcpc-eyebrow mb-1">1. How does the work stand?</legend>
            <div className="flex flex-wrap gap-2">
              {STATUSES.map((value) => (
                <label key={value} className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-md border px-3 text-sm ${status === value ? 'border-primary bg-primary-soft font-bold' : 'border-border'}`}>
                  <input type="radio" className="size-4" name={`status-${instruction.id}`} checked={status === value} onChange={() => setStatus(value)} />
                  {STATUS_WORDS[value]}
                </label>
              ))}
            </div>
          </fieldset>
          <div>
            <label htmlFor={`note-${instruction.id}`} className="pcpc-eyebrow">2. What did you see?</label>
            <textarea id={`note-${instruction.id}`} className="pcpc-input mt-1 min-h-20" value={note} onChange={(event) => setNote(event.target.value)} />
          </div>
          <div>
            <p className="pcpc-eyebrow mb-1">3. Photographs {status === 'done' && fillerRole === 'clerk_of_works' ? '(needed to verify)' : '(optional)'}</p>
            <button type="button" aria-expanded={photos} onClick={() => setPhotos(!photos)} className="pcpc-btn pcpc-btn-secondary min-h-11 text-xs">
              <Icon name="camera" className="size-4" />
              {photos ? 'Hide photographs' : 'Add or see photographs'}
            </button>
            {photos && (
              <div className="mt-2">
                <InstructionEvidence projectId={projectId} instructionId={instruction.id} canAttach currentUserId={currentUserId} />
              </div>
            )}
          </div>
          {problem && <p role="alert" className="text-xs text-danger">{problem}</p>}
          <div className="flex items-center gap-3">
            <button type="submit" disabled={saveLine.isPending} className="pcpc-btn pcpc-btn-primary min-h-11 disabled:opacity-60">4. {line ? 'Update' : 'Save'}</button>
            {line && <span className="text-xs text-muted-foreground">{`Saved as ${STATUS_WORDS[line.status]}${line.reportedByContractor ? ' (reported by the contractor)' : ''}`}</span>}
          </div>
        </form>
      )}
    </li>
  );
}
