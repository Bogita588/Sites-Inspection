'use client';

import { useState } from 'react';

import { EntryLine } from '@/components/sim/EntryLine';
import type { InstructionFormData } from '@/components/inspection/NewInstructionDialog';
import type { ObservationFormData } from '@/components/inspection/NewObservationDialog';
import { filledLines, toInstructionForm, toObservationForm, toSuggestionForm, type LineRules, type SaveContext, type SimLine } from '@/lib/sim-lines';
import type { LineStore } from '@/lib/sim-lines-store';
import type { SuggestionFormData } from '@/lib/suggestions';
import { useSimLines } from '@/lib/use-sim-lines';
import type { ProjectOrganisation } from '@/types/api';
import type { Discipline, Observation } from '@/types/view';

export interface EntryActions {
  observation: (form: ObservationFormData) => Promise<void>;
  suggestion: (form: SuggestionFormData) => Promise<void>;
  instruction: (form: InstructionFormData, options: { announce: false; onIssued: (issued: { id: string; reference: string }) => void }) => Promise<void>;
}

interface Props {
  pageKey: string;
  visitId: string;
  rules: LineRules;
  disciplines: Discipline[];
  observations: Observation[];
  contractors: ProjectOrganisation[];
  /** How many entries are already saved on the page: the lines are numbered after them. */
  savedCount: number;
  canIssue: boolean;
  actions: EntryActions;
  onIssued: (issued: { id: string; reference: string }) => void;
  /** For tests. */
  store?: LineStore;
}

/**
 * The writing area of a manual page: numbered lines you type straight into, with an empty one always waiting, and a bar that saves
 * them all. Nothing opens a form. What is typed is kept in the browser until it is saved.
 */
export function EntryLines({ pageKey, visitId, rules, disciplines, observations, contractors, savedCount, canIssue, actions, onIssued, store }: Props) {
  const sim = useSimLines({ pageKey, rules, ...(store ? { store } : {}) });
  const [pageContractor, setPageContractor] = useState('');
  const [summary, setSummary] = useState<string | null>(null);

  if (rules.allowed.length === 0) return null;

  const contractorId = contractors.length === 1 ? contractors[0]!.id : pageContractor;
  const context: SaveContext = { visitId, onBehalf: rules.onBehalf, contractorId };
  const filled = filledLines(sim.lines);
  const hasInstruction = filled.some((line) => line.kind === 'instruction');
  const showContractor = rules.allowed.includes('instruction') && contractors.length > 1;

  async function run(line: SimLine, issue: boolean): Promise<void> {
    if (line.kind === 'observation') return actions.observation(toObservationForm(line, context));
    if (line.kind === 'suggestion') return actions.suggestion(toSuggestionForm(line, context));
    return actions.instruction(toInstructionForm(line, context, issue), { announce: false, onIssued });
  }

  async function save(issue: boolean) {
    setSummary(null);
    const result = await sim.saveAll((line) => run(line, issue));
    if (result.saved === 0 && result.failed === 0) return;
    setSummary(
      result.failed === 0
        ? `${result.saved} ${result.saved === 1 ? 'entry' : 'entries'} saved.`
        : `${result.saved} saved, ${result.failed} not saved. The ones that failed are still below, with the reason.`,
    );
  }

  return (
    <section aria-label="Write on this page" className="space-y-2">
      {sim.restored > 0 && <p role="status" className="rounded-md border border-info/30 bg-info-soft/30 p-2 text-xs">{`${sim.restored} unsaved ${sim.restored === 1 ? 'entry was' : 'entries were'} kept from your last visit to this page.`}</p>}
      {!sim.persistent && <p role="status" className="rounded-md border border-border bg-surface p-2 text-xs text-muted-foreground">Your browser is not keeping unsaved entries. Save before you leave this page.</p>}

      {showContractor && (
        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor="page-contractor" className="pcpc-eyebrow">Instructions on this page go to</label>
          <select id="page-contractor" value={pageContractor} onChange={(event) => setPageContractor(event.target.value)} className="pcpc-input w-full text-base sm:w-64 md:text-sm">
            <option value="">Not assigned yet</option>
            {contractors.map((entry) => <option key={entry.id} value={entry.id}>{entry.organisationName}</option>)}
          </select>
        </div>
      )}

      <ol aria-label="Entries to write">
        {sim.lines.map((line, index) => (
          <EntryLine
            key={line.id}
            line={line}
            number={savedCount + index + 1}
            rules={rules}
            disciplines={disciplines}
            observations={observations}
            contractors={contractors}
            status={sim.statuses[line.id]}
            onChange={(patch) => sim.update(line.id, patch)}
            onType={(value) => sim.setType(line.id, value)}
            onRemove={() => sim.remove(line.id)}
            onLeave={sim.tidy}
          />
        ))}
      </ol>

      {summary && <p role="status" className="text-xs font-semibold">{summary}</p>}

      {sim.ready > 0 && (
        <div className="sticky bottom-[calc(3.5rem+env(safe-area-inset-bottom))] z-20 -mx-1 flex flex-col gap-2 rounded-lg border border-border bg-card p-3 shadow-lg sm:flex-row sm:items-center sm:justify-between md:bottom-2">
          <p className="text-sm font-bold">{`${sim.ready} ${sim.ready === 1 ? 'entry' : 'entries'} ready`}</p>
          <div className="flex flex-col gap-2 sm:flex-row">
            <button type="button" onClick={() => void save(false)} className="pcpc-btn pcpc-btn-secondary min-h-11">{sim.busy ? 'Saving...' : canIssue && hasInstruction ? 'Save instructions as drafts' : 'Save'}</button>
            {canIssue && hasInstruction && (
              <button type="button" onClick={() => void save(true)} className="pcpc-btn pcpc-btn-primary min-h-11">{sim.busy ? 'Saving...' : 'Save and issue instructions'}</button>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
