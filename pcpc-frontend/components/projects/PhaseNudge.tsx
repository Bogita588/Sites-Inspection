'use client';

import { useState } from 'react';

import { PHASE_LABEL } from '@/lib/format';
import { dismissNudge, nudgeDismissed } from '@/lib/phase-notice';
import type { ApiProjectOverview } from '@/types/api';

/** A quiet suggestion for the project manager. It changes nothing: "Change phase" opens the form, "Not now" hides it. */
export function PhaseNudge({ projectId, nudge, onChange }: { projectId: string; nudge: ApiProjectOverview['phaseNudge']; onChange: () => void }) {
  const [, refresh] = useState(0);
  if (!nudge || nudgeDismissed(projectId, nudge.suggestedPhase)) return null;
  return (
    <section aria-label="Phase suggestion" className="mb-4 rounded-md border border-info px-3 py-3 text-sm">
      <p>
        <strong>{`Should this project be ${PHASE_LABEL[nudge.suggestedPhase]}?`}</strong> {nudge.reason}
      </p>
      <p className="mt-3 flex flex-wrap gap-2">
        <button type="button" onClick={onChange} className="pcpc-btn pcpc-btn-primary min-h-11 text-sm">Change phase</button>
        <button type="button" onClick={() => { dismissNudge(projectId, nudge.suggestedPhase); refresh((n) => n + 1); }} className="pcpc-btn pcpc-btn-secondary min-h-11 text-sm">Not now</button>
      </p>
    </section>
  );
}
