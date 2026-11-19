import { PHASE_LABEL, formatDate } from '@/lib/format';
import type { PhaseHistoryEntry } from '@/types/api';

/** How the project got to its phase, newest first. PLENG only. */
export function PhaseHistory({ entries }: { entries: PhaseHistoryEntry[] }) {
  if (entries.length === 0) return null;
  const newestFirst = [...entries].reverse();
  return (
    <section aria-label="Phase history" className="pcpc-card mt-4 p-4">
      <h2 className="pcpc-eyebrow mb-3">Phase history</h2>
      <ol className="space-y-3">
        {newestFirst.map((entry) => (
          <li key={entry.id} className="text-sm">
            <p>
              <strong>{PHASE_LABEL[entry.toPhase]}</strong>
              {entry.fromPhase && <span className="text-muted-foreground">{` (from ${PHASE_LABEL[entry.fromPhase]})`}</span>}
              <span className="text-muted-foreground">{` · from ${formatDate(entry.effectiveDate)}`}</span>
            </p>
            {entry.note && <p className="mt-0.5">{entry.note}</p>}
            {entry.changedByName && <p className="mt-0.5 text-xs text-muted-foreground">{`Recorded by ${entry.changedByName}`}</p>}
          </li>
        ))}
      </ol>
    </section>
  );
}
