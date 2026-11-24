'use client';

import { useState } from 'react';

import { Icon } from '@/components/ui/Icon';
import type { ProjectMember } from '@/types/api';

/**
 * The instructions of a closed inspection that the contractor has not acknowledged yet. The contractor acknowledges all of them in one
 * tap; PLENG can write it down for them (after a phone call or a signed book) by choosing who acknowledged.
 */
export function AcknowledgeSetBanner({
  count,
  canAcknowledge,
  canRecord,
  contractors,
  onAcknowledge,
  onRecord,
}: {
  count: number;
  canAcknowledge: boolean;
  canRecord: boolean;
  contractors: ProjectMember[];
  onAcknowledge: () => Promise<void>;
  onRecord: (contactUserId: string) => Promise<void>;
}) {
  const [contractorId, setContractorId] = useState(contractors.length === 1 ? contractors[0]!.userId : '');
  const [busy, setBusy] = useState(false);
  if (count === 0 || (!canAcknowledge && !canRecord)) return null;

  async function run(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    try {
      await action();
    } catch {
      // The reason was shown.
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-label="Acknowledge the instructions" className="mb-4 rounded-md border border-info/40 bg-info-soft/40 p-3">
      <p className="flex items-center gap-2 text-sm font-bold">
        <Icon name="alert" className="size-4" />
        {count === 1 ? '1 instruction from this inspection is waiting to be acknowledged' : `${count} instructions from this inspection are waiting to be acknowledged`}
      </p>
      {canAcknowledge ? (
        <div className="mt-2">
          <p className="mb-2 text-xs text-muted-foreground">Acknowledging confirms you have received all of them. You can reply on each one afterwards if something changes (cost, time, a revision).</p>
          <button type="button" disabled={busy} onClick={() => void run(onAcknowledge)} className="pcpc-btn pcpc-btn-primary min-h-11 disabled:opacity-60">
            <Icon name="check" className="size-4" />
            {count === 1 ? 'Acknowledge it' : `Acknowledge all ${count}`}
          </button>
        </div>
      ) : (
        <div className="mt-2 flex flex-wrap items-end gap-2">
          <div>
            <label htmlFor="record-ack-contractor" className="pcpc-eyebrow">Contractor representative who acknowledged</label>
            <select id="record-ack-contractor" className="pcpc-input mt-1 min-h-11" value={contractorId} onChange={(event) => setContractorId(event.target.value)}>
              <option value="">Choose who acknowledged</option>
              {contractors.map((member) => (
                <option key={member.userId} value={member.userId}>{member.fullName}</option>
              ))}
            </select>
          </div>
          <button type="button" disabled={busy || !contractorId} onClick={() => void run(() => onRecord(contractorId))} className="pcpc-btn pcpc-btn-primary min-h-11 disabled:opacity-60">
            Record their acknowledgement
          </button>
        </div>
      )}
    </section>
  );
}
