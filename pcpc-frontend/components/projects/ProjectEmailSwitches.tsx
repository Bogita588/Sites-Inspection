'use client';

import { Switch } from '@/components/ui/Switch';
import { useSetProjectEmailSwitches } from '@/lib/queries';
import { useSave } from '@/lib/use-save';
import type { Project } from '@/types/api';

type Body = Parameters<ReturnType<typeof useSetProjectEmailSwitches>['mutateAsync']>[0];

/**
 * The project manager's email switches for this project: who is emailed when an inspection is closed, and whether the team is told when one is
 * scheduled or cancelled. The client side starts OFF. Each person can still switch the "Inspections" emails off for themselves in their account.
 */
export function ProjectEmailSwitches({ project }: { project: Pick<Project, 'id' | 'emailClosingContractor' | 'emailClosingClient' | 'emailScheduled'> }) {
  const set = useSetProjectEmailSwitches(project.id);
  const save = useSave();
  const rows: { key: keyof Body; on: boolean; label: string; hint: string }[] = [
    { key: 'closingToContractor', on: project.emailClosingContractor !== false, label: 'Email the contractor when an inspection is closed', hint: 'The closing email lists the instructions issued on it.' },
    { key: 'closingToClient', on: project.emailClosingClient === true, label: 'Email the client side when an inspection is closed', hint: 'Client and beneficiary representatives get a short email to read the page, without the instructions.' },
    { key: 'scheduledToTeam', on: project.emailScheduled !== false, label: 'Email the team when an inspection is scheduled or cancelled', hint: 'The project manager, consultants, clerk of works and contractor.' },
  ];

  return (
    <section className="pcpc-card mb-5 max-w-xl p-4" aria-labelledby="project-email-switches">
      <h2 id="project-email-switches" className="pcpc-eyebrow mb-1">Emails on this project</h2>
      <p className="mb-3 text-xs text-muted-foreground">Choose who is emailed about inspections. People are always told in the bell; this is only the email.</p>
      <ul className="divide-y divide-border">
        {rows.map((row) => (
          <li key={row.key} className="flex items-center justify-between gap-4 py-3">
            <span className="min-w-0">
              <span className="block text-sm font-semibold">{row.label}</span>
              <span className="block text-xs text-muted-foreground">{row.hint}</span>
            </span>
            <Switch
              on={row.on}
              label={row.label}
              disabled={set.isPending}
              onChange={(next) => void save(async () => void (await set.mutateAsync({ [row.key]: next })), next ? 'Switched on.' : 'Switched off.').catch(() => undefined)}
            />
          </li>
        ))}
      </ul>
    </section>
  );
}
