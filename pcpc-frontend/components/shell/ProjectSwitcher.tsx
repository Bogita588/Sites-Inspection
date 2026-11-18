'use client';

import { projectHref } from '@/lib/project-route';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';

import { Icon } from '@/components/ui/Icon';
import { useProjects } from '@/lib/queries';
import type { ProjectDetail } from '@/types/api';

/**
 * The project's name at the top of its menu. It opens a list of the person's other projects, each going straight to that project's
 * dashboard, so switching never needs a trip back to the first page.
 */
export function ProjectSwitcher({ project, currentId }: { project: Pick<ProjectDetail, 'name' | 'reference'> | undefined; currentId: string }) {
  const projects = useProjects();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (!ref.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const others = (projects.data ?? []).filter((entry) => entry.id !== currentId);

  return (
    <div ref={ref} className="relative px-2 pb-3 lg:px-3">
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label="Switch project"
        onClick={() => setOpen((value) => !value)}
        className="flex w-full min-h-12 items-center gap-2 rounded-md border border-sidebar-border px-3 py-2 text-left hover:bg-accent/10"
      >
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-bold">{project?.name ?? 'Project'}</span>
          {project && <span className="block truncate text-2xs font-bold tracking-wide uppercase opacity-60">{project.reference}</span>}
        </span>
        <Icon name="chevron" className={`size-4 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <ul role="listbox" aria-label="Your projects" className="absolute inset-x-2 z-40 mt-1 max-h-72 overflow-y-auto rounded-lg border border-border bg-popover p-1 text-foreground shadow-lg lg:inset-x-3">
          {others.length === 0 && <li className="px-3 py-2 text-xs text-muted-foreground">You have no other projects.</li>}
          {others.map((entry) => (
            <li key={entry.id} role="option" aria-selected={false}>
              <Link href={projectHref(entry)} onClick={() => setOpen(false)} className="block rounded-md px-3 py-2 hover:bg-accent">
                <span className="block truncate text-sm font-semibold">{entry.name}</span>
                <span className="block truncate text-2xs text-muted-foreground">{entry.reference}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
