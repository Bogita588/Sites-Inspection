import Link from 'next/link';

import { EmptyState } from '@/components/ui/EmptyState';
import type { ApiOverviewProject, Project } from '@/types/api';

/**
 * What is waiting on the person, by project: the same number that shows in the menu and under "Waiting on you" on the Follow-up page
 * (instructions and suggestions). Each line opens that project's Follow-up page.
 */
export function AttentionPanel({ projects, counts }: { projects: Project[]; counts: ApiOverviewProject[] }) {
  const lines = counts
    .filter((entry) => entry.awaitingYou > 0)
    .map((entry) => ({ entry, project: projects.find((project) => project.id === entry.projectId) }))
    .filter((line): line is { entry: ApiOverviewProject; project: Project } => Boolean(line.project))
    .sort((a, b) => b.entry.awaitingYou - a.entry.awaitingYou);

  const total = lines.reduce((sum, line) => sum + line.entry.awaitingYou, 0);

  return (
    <section aria-label="Waiting on you" className="pcpc-card overflow-hidden border-t-4 border-t-warning">
      <div className="border-b border-border bg-warning-soft p-3 md:p-4">
        <h2 className="text-xl font-bold">Waiting on you</h2>
        <p className="mt-0.5 text-sm text-muted-foreground">{lines.length === 0 ? 'Instructions and suggestions that need your action.' : `${total} ${total === 1 ? 'item needs' : 'items need'} your action${lines.length > 1 ? `, across ${lines.length} projects` : ''}.`}</p>
      </div>
      {lines.length === 0 ? (
        <div className="p-4">
          <EmptyState title="Nothing is waiting on you">When an instruction needs you, it shows up here.</EmptyState>
        </div>
      ) : (
        <ul className="divide-y divide-border">
          {lines.map(({ entry, project }) => (
            <li key={project.id}>
              <Link href={`/projects/${project.id}/sim/follow-up`} className="flex items-center gap-3 px-3 py-3 hover:bg-accent md:px-4">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-warning-soft text-sm font-bold text-warning ring-1 ring-warning/40">{entry.awaitingYou}</span>
                <span className="min-w-0">
                  <span className="block truncate text-sm font-bold">{`${entry.awaitingYou} ${entry.awaitingYou === 1 ? 'item' : 'items'} waiting`}</span>
                  <span className="block truncate text-sm text-muted-foreground">{`${project.name} \u00b7 ${project.reference}`}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
