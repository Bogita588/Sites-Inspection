'use client';

import { useState } from 'react';

import { Icon } from '@/components/ui/Icon';
import { DEFAULT_FILTERS, type CalendarFilters as Filters, type ItemKind } from '@/lib/calendar';

const KIND_OPTIONS: { kind: ItemKind; label: string }[] = [
  { kind: 'inspection', label: 'Scheduled inspections' },
  { kind: 'instruction_due', label: 'Instruction deadlines' },
  { kind: 'project_start', label: 'Project start dates' },
  { kind: 'project_end', label: 'Project end dates' },
  { kind: 'inspection_done', label: 'Past inspections (history)' },
  { kind: 'instruction_done', label: 'Finished instructions (history)' },
];

/** What to show on the calendar: which projects, and which kinds of thing. The choice is kept for next time. */
export function CalendarFilters({ filters, projects, onChange }: { filters: Filters; projects: { id: string; name: string }[]; onChange: (next: Filters) => void }) {
  const [open, setOpen] = useState(false);
  const changed = filters.projectIds !== null || KIND_OPTIONS.some((o) => filters.kinds[o.kind] !== DEFAULT_FILTERS.kinds[o.kind]);
  const chosen = new Set(filters.projectIds ?? projects.map((p) => p.id));

  function toggleProject(id: string) {
    const next = new Set(chosen);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    // Every project ticked is the same as "all", and stays that way when new projects arrive.
    onChange({ ...filters, projectIds: next.size === projects.length ? null : [...next] });
  }

  return (
    <div>
      <button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)} className="pcpc-btn pcpc-btn-secondary min-h-11 text-xs">
        <Icon name="filter" className="size-4" />
        Show{changed ? ' (changed)' : ''}
      </button>
      {open && (
        <div role="group" aria-label="What to show" className="pcpc-card mt-2 grid gap-4 p-3 sm:grid-cols-2">
          {projects.length > 1 && (
            <fieldset>
              <legend className="mb-1 text-xs font-bold">Projects</legend>
              <ul className="space-y-1">
                {projects.map((p) => (
                  <li key={p.id}>
                    <label className="flex min-h-11 items-center gap-2 text-sm">
                      <input type="checkbox" checked={chosen.has(p.id)} onChange={() => toggleProject(p.id)} />
                      {p.name}
                    </label>
                  </li>
                ))}
              </ul>
            </fieldset>
          )}
          <fieldset>
            <legend className="mb-1 text-xs font-bold">What</legend>
            <ul className="space-y-1">
              {KIND_OPTIONS.map((o) => (
                <li key={o.kind}>
                  <label className="flex min-h-11 items-center gap-2 text-sm">
                    <input type="checkbox" checked={filters.kinds[o.kind]} onChange={(e) => onChange({ ...filters, kinds: { ...filters.kinds, [o.kind]: e.target.checked } })} />
                    {o.label}
                  </label>
                </li>
              ))}
            </ul>
          </fieldset>
          {changed && (
            <div className="sm:col-span-2">
              <button type="button" className="pcpc-btn pcpc-btn-secondary text-xs" onClick={() => onChange(DEFAULT_FILTERS)}>Show everything again</button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
