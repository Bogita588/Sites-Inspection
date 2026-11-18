'use client';

import { useMemo, useState } from 'react';

import { Icon } from '@/components/ui/Icon';
import { errorMessage } from '@/lib/errors';
import { formatDate } from '@/lib/format';
import { numberingFor } from '@/lib/instruction-groups';
import type { SiteInstruction } from '@/types/view';

const COMMENT = 'Contractor acknowledges receipt & compliance timeline';

/**
 * For the contractor: acknowledge several issued instructions in one go, for example the three written for one finding. It is only a
 * shortcut for pressing "Acknowledge" on each: every instruction is acknowledged on its own, one after another, and each has its own
 * entry in its history and its own notice. One that cannot be acknowledged does not stop the others, and is named in the result.
 * Responding, evidence and submitting are never done in a batch.
 */
export function AcknowledgeSeveral({ instructions, onAcknowledge }: { instructions: SiteInstruction[]; onAcknowledge: (id: string, comment: string) => void | Promise<void> }) {
  const waiting = useMemo(() => instructions.filter((entry) => entry.status === 'issued'), [instructions]);
  const numbering = useMemo(() => numberingFor(instructions), [instructions]);
  const [open, setOpen] = useState(false);
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const [confirming, setConfirming] = useState(false);
  const [working, setWorking] = useState(false);
  const [result, setResult] = useState<{ done: number; failed: { reference: string; reason: string }[] } | null>(null);

  if (waiting.length < 2 && !result) return null;

  const groups = new Map<string, SiteInstruction[]>();
  for (const entry of waiting) {
    const key = entry.observationReference ?? 'Not linked to an observation';
    groups.set(key, [...(groups.get(key) ?? []), entry]);
  }
  const picked = waiting.filter((entry) => chosen.has(entry.id));
  const toggle = (ids: string[], on: boolean) => setChosen((current) => new Set(on ? [...current, ...ids] : [...current].filter((id) => !ids.includes(id))));

  async function run() {
    setWorking(true);
    const failed: { reference: string; reason: string }[] = [];
    let done = 0;
    for (const entry of picked) {
      try {
        await onAcknowledge(entry.id, COMMENT);
        done += 1;
      } catch (error) {
        failed.push({ reference: entry.reference, reason: errorMessage(error) });
      }
    }
    setWorking(false);
    setConfirming(false);
    setChosen(new Set());
    setResult({ done, failed });
  }

  return (
    <section aria-label="Acknowledge several instructions" className="rounded-lg border border-border bg-card p-3">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-xs font-bold">{waiting.length > 0 ? `${waiting.length} instructions are waiting for you to acknowledge` : 'Acknowledgement done'}</p>
        {waiting.length > 0 && (
          <button type="button" aria-expanded={open} onClick={() => { setOpen((value) => !value); setResult(null); }} className="pcpc-btn pcpc-btn-secondary ml-auto min-h-11 text-xs">
            {open ? 'Hide' : 'Acknowledge several at once'}
          </button>
        )}
      </div>

      {result && (
        <div role="status" className="mt-2 text-xs">
          {result.done > 0 && <p className="font-semibold text-success">{`${result.done} ${result.done === 1 ? 'instruction' : 'instructions'} acknowledged.`}</p>}
          {result.failed.map((entry) => (
            <p key={entry.reference} className="font-semibold text-danger">{`${entry.reference} could not be acknowledged. ${entry.reason}`}</p>
          ))}
        </div>
      )}

      {open && waiting.length > 0 && (
        <div className="mt-3 space-y-3">
          {[...groups.entries()].map(([label, entries]) => (
            <fieldset key={label} className="rounded-md border border-border p-2">
              <legend className="px-1 text-2xs font-bold uppercase tracking-wide text-muted-foreground">{label}</legend>
              <label className="flex min-h-11 items-center gap-2 text-xs font-semibold">
                <input
                  type="checkbox"
                  checked={entries.every((entry) => chosen.has(entry.id))}
                  onChange={(event) => toggle(entries.map((entry) => entry.id), event.target.checked)}
                  className="size-4"
                />
                {`Select all ${entries.length} for ${label}`}
              </label>
              <ul>
                {entries.map((entry) => {
                  const place = numbering.get(entry.id);
                  return (
                    <li key={entry.id}>
                      <label className="flex min-h-11 items-start gap-2 py-1 text-xs">
                        <input type="checkbox" checked={chosen.has(entry.id)} onChange={(event) => toggle([entry.id], event.target.checked)} className="mt-0.5 size-4" />
                        <span>
                          <span className="pcpc-code font-bold">{entry.reference}</span>
                          {place && <span className="ml-1.5 text-2xs text-muted-foreground">{`${place.n} of ${place.of}`}</span>}
                          <span className="block font-semibold">{entry.title}</span>
                          {entry.dueDate && <span className="block text-2xs text-muted-foreground">{`Due ${formatDate(entry.dueDate)}`}</span>}
                        </span>
                      </label>
                    </li>
                  );
                })}
              </ul>
            </fieldset>
          ))}

          {confirming ? (
            <div role="alertdialog" aria-label="Confirm acknowledgement" className="rounded-md border border-border bg-surface p-3 text-xs">
              <p className="font-bold">{`You are acknowledging ${picked.map((entry) => entry.reference).join(', ')}.`}</p>
              <p className="mt-1 text-muted-foreground">Each one is recorded separately, as if you had acknowledged it on its own. Acknowledging is not completing the work.</p>
              <div className="mt-2 flex gap-2">
                <button type="button" disabled={working} onClick={() => void run()} className="pcpc-btn pcpc-btn-primary min-h-11 text-xs disabled:opacity-60">
                  <Icon name="check" className="size-4" />
                  {working ? 'Acknowledging…' : 'Yes, acknowledge them'}
                </button>
                <button type="button" disabled={working} onClick={() => setConfirming(false)} className="pcpc-btn pcpc-btn-secondary min-h-11 text-xs">Back</button>
              </div>
            </div>
          ) : (
            <button type="button" disabled={picked.length === 0} onClick={() => setConfirming(true)} className="pcpc-btn pcpc-btn-primary min-h-11 text-xs disabled:opacity-60">
              {`Acknowledge selected (${picked.length})`}
            </button>
          )}
        </div>
      )}
    </section>
  );
}
