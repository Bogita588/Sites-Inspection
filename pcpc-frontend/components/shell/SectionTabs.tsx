'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

import { inSection, onScreen, sectionsFor } from '@/lib/portal';
import { useSession } from '@/lib/session';
import { useProjectPath } from '@/lib/project-route';

/**
 * The screens inside the section the person is in (Site inspection: Site Instruction Book, Observations, Instructions; Progress: Instructions, Field
 * reports and time) as tabs across the top. The wide sidebar lists the same screens under the section, so these show on phones and
 * tablets, where the menu has no room for them.
 */
export function SectionTabs({ projectId, waiting = 0 }: { projectId: string; waiting?: number }) {
  const { session } = useSession();
  const pathname = usePathname();
  const path = useProjectPath(projectId);
  const base = path();
  const under = pathname.startsWith(base) ? pathname.slice(base.length) : '';
  const section = sectionsFor(session, projectId).find((entry) => entry.children && inSection(entry, under));
  if (!section?.children || section.children.length < 2) return null;
  return (
    <nav aria-label={`${section.label} screens`} className="mb-4 lg:hidden">
      <ul className="flex gap-1 overflow-x-auto rounded-lg border border-border bg-card p-1">
        {section.children.map((child) => {
          const active = onScreen(child, under);
          return (
            <li key={child.key} className="flex-1">
              <Link
                href={`${base}${child.path}`}
                aria-current={active ? 'page' : undefined}
                className={`flex min-h-11 items-center justify-center rounded-md px-2 text-center text-xs leading-tight font-bold sm:text-sm ${active ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-accent'}`}
              >
                {child.label}
                {child.key === 'follow-up' && waiting > 0 && <span className="ml-1.5 rounded-full bg-attention px-1.5 text-xs font-bold text-attention-foreground"><span className="sr-only">{`${waiting} waiting for you, `}</span>{waiting}</span>}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
