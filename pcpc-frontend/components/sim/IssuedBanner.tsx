'use client';

import { useState } from 'react';

import { EmailContractorDialog } from '@/components/inspection/InstructionEmailPanel';

export interface IssuedInstruction {
  id: string;
  reference: string;
}

/**
 * After instructions are issued from the page, says which, and offers the prepared email for each. Issuing several at once does not open
 * a window per instruction; the person chooses when to email.
 */
export function IssuedBanner({ projectId, issued, canEmail, onDismiss }: { projectId: string; issued: IssuedInstruction[]; canEmail: boolean; onDismiss: () => void }) {
  const [emailing, setEmailing] = useState<string | null>(null);
  if (issued.length === 0) return null;
  return (
    <section role="status" aria-label="Instructions issued" className="rounded-lg border border-success/40 bg-success-soft p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-bold">{issued.length === 1 ? '1 instruction issued' : `${issued.length} instructions issued`}</h3>
        <button type="button" onClick={onDismiss} className="pcpc-btn pcpc-btn-ghost min-h-11 text-xs">Dismiss</button>
      </div>
      {canEmail && (
        <ul className="mt-1 space-y-1.5">
          {issued.map((entry) => (
            <li key={entry.id} className="flex flex-wrap items-center gap-2 text-xs">
              <span className="pcpc-eyebrow">{entry.reference}</span>
              <button type="button" aria-label={`Prepare the email for ${entry.reference}`} onClick={() => setEmailing(entry.id)} className="pcpc-btn pcpc-btn-secondary min-h-11 text-xs">Prepare email</button>
            </li>
          ))}
        </ul>
      )}
      {emailing && <EmailContractorDialog projectId={projectId} instructionId={emailing} onClose={() => setEmailing(null)} />}
    </section>
  );
}
