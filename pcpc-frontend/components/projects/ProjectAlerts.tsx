'use client';

import { useState } from 'react';

import { Switch } from '@/components/ui/Switch';
import { useSetProjectAlerts } from '@/lib/queries';
import { useSave } from '@/lib/use-save';
import type { Project } from '@/types/api';

const dayText = (value: string) => new Date(`${value}T00:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const today = () => new Date().toISOString().slice(0, 10);

/** The project manager's own switch for alerts on this project, and a pause that ends by itself. */
export function ProjectAlerts({ project }: { project: Pick<Project, 'id' | 'alertsEnabled' | 'alertsPausedUntil'> }) {
  const set = useSetProjectAlerts(project.id);
  const save = useSave();
  const [day, setDay] = useState('');
  const on = project.alertsEnabled !== false;
  const paused = project.alertsPausedUntil && project.alertsPausedUntil >= today() ? project.alertsPausedUntil : null;
  const run = (body: { enabled?: boolean; pausedUntil?: string | null }, done: string) => void save(async () => void (await set.mutateAsync(body)), done).catch(() => undefined);

  return (
    <section className="pcpc-card mb-5 max-w-xl p-4" aria-labelledby="project-alerts">
      <h2 id="project-alerts" className="pcpc-eyebrow mb-1">Alerts on this project</h2>
      <p className="mb-3 text-xs text-muted-foreground">Nudges to the team when an instruction goes quiet, nears its date or is overdue. Pause them for a site shutdown or holiday; they come back by themselves.</p>
      <div className="flex items-center justify-between gap-4">
        <span className="text-sm font-semibold">{on ? 'Alerts are on' : 'Alerts are off'}</span>
        <Switch on={on} label="Alerts on this project" disabled={set.isPending} onChange={(next) => run({ enabled: next }, next ? 'Alerts are on.' : 'Alerts are off.')} />
      </div>
      {on && (
        <div className="mt-3 text-sm">
          {paused ? (
            <div className="flex flex-wrap items-center gap-3">
              <span>Paused until {dayText(paused)}.</span>
              <button type="button" className="pcpc-btn pcpc-btn-secondary min-h-11 text-xs" disabled={set.isPending} onClick={() => run({ pausedUntil: null }, 'The pause has ended.')}>End the pause</button>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <label className="flex items-center gap-2">
                Pause until
                <input type="date" min={today()} value={day} onChange={(event) => setDay(event.target.value)} className="min-h-11 rounded-md border border-border bg-card px-3 text-sm" />
              </label>
              <button type="button" className="pcpc-btn pcpc-btn-secondary min-h-11 text-xs" disabled={!day || set.isPending} onClick={() => { run({ pausedUntil: day }, 'Alerts are paused.'); setDay(''); }}>Pause</button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
