'use client';

import type { ReportDerived } from '@/types/api';

const day = (iso: string): string => new Date(iso).toLocaleDateString('en-GB', { timeZone: 'Africa/Nairobi', weekday: 'short', day: 'numeric', month: 'short' });

/** What the platform already knows about the week, listed for the clerk of works to see (and printed in the report): never typed. */
export function WeekRecords({ derived }: { derived: ReportDerived | undefined }) {
  const issued = derived?.instructionsIssued ?? [];
  const closed = derived?.inspectionsClosed ?? [];
  return (
    <section aria-label="Already recorded this week" className="pcpc-card space-y-2 bg-muted/40 p-4 text-sm">
      <h3 className="text-xs font-bold uppercase tracking-wide text-muted-foreground">Already recorded this week (printed for you)</h3>
      {issued.length === 0 && closed.length === 0 && <p className="text-muted-foreground">No site instructions were issued and no inspections were closed in the platform this week.</p>}
      {issued.length > 0 && (
        <div>
          <p className="font-medium">Site instructions issued</p>
          <ul className="list-disc space-y-1 pl-5">{issued.map((i) => <li key={i.id}>{`${i.reference}: ${i.title} (${day(i.issuedAt)})`}</li>)}</ul>
        </div>
      )}
      {closed.length > 0 && (
        <div>
          <p className="font-medium">Inspections closed</p>
          <ul className="list-disc space-y-1 pl-5">{closed.map((v) => <li key={v.id}>{`${v.reference} (${day(v.closedAt)}): ${v.purpose}`}</li>)}</ul>
        </div>
      )}
    </section>
  );
}
