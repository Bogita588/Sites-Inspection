'use client';

import Link from 'next/link';

import { canDo } from '@/lib/portal';
import { useProjectPath } from '@/lib/project-route';
import { useSession } from '@/lib/session';

const TABS = [
  { key: 'inspections', label: 'Inspections', path: '/sim', permission: 'sim_page:view' },
  { key: 'observations', label: 'Observations', path: '/sim/observations', permission: 'site_visit:view' },
  { key: 'instructions', label: 'Instructions', path: '/sim/instructions', permission: 'instruction:view' },
  { key: 'suggestions', label: 'Suggestions', path: '/sim/suggestions', permission: 'suggestion:view' },
] as const;

export type SibTab = (typeof TABS)[number]['key'];

/**
 * The screens of the Site Instruction Book: the inspections, and every observation, instruction and suggestion written in them. Each person
 * sees the tabs they may open. Acting on instructions (acknowledge, reply, verify) stays under Progress.
 */
export function SibTabs({ projectId, current, waiting = 0 }: { projectId: string; current: SibTab; waiting?: number }) {
  const { session } = useSession();
  const path = useProjectPath(projectId);
  const tabs = TABS.filter((tab) => canDo(session, tab.permission, projectId));
  if (tabs.length < 2) return null;
  return (
    <nav aria-label="Site Instruction Book screens" className="mb-4">
      <ul className="flex gap-1 overflow-x-auto rounded-lg border border-border bg-card p-1">
        {tabs.map((tab) => (
          <li key={tab.key} className="flex-1">
            <Link
              href={path(tab.path)}
              aria-current={tab.key === current ? 'page' : undefined}
              className={`flex min-h-11 items-center justify-center rounded-md px-2 text-center text-xs leading-tight font-bold sm:text-sm ${tab.key === current ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-accent'}`}
            >
              {tab.label}
              {tab.key === 'instructions' && waiting > 0 && (
                <span className="ml-1.5 inline-flex min-w-5 items-center justify-center rounded-full border border-warning bg-warning-soft px-1.5 text-2xs font-bold text-foreground">
                  {waiting}
                  <span className="sr-only">{waiting === 1 ? ' instruction waiting for you' : ' instructions waiting for you'}</span>
                </span>
              )}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
