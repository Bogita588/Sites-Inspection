'use client';

import Link from 'next/link';
import { useParams, usePathname, useRouter } from 'next/navigation';
import { useEffect, type ReactNode } from 'react';

import { PhaseNotice } from '@/components/projects/PhaseNotice';
import { LoadingBlock } from '@/components/ui/Spinner';
import { ProjectRouteProvider } from '@/lib/project-route';
import { useProjectLookup } from '@/lib/queries';

/**
 * Every page of a project lives under its NAME in the address (/projects/kilimani-primary-school/sim). This finds the project that
 * name belongs to, sends the person to the current name when they arrived by an old address, a renamed one or the project's id (a link in
 * an old email), and gives the pages below the project's id, which is what the server is asked about.
 */
export default function ProjectLayout({ children }: { children: ReactNode }) {
  const { projectId: segment } = useParams<{ projectId: string }>();
  const pathname = usePathname();
  const router = useRouter();
  const lookup = useProjectLookup(segment);
  const current = lookup.data;

  useEffect(() => {
    if (!current || current.slug === segment) return;
    const rest = pathname.startsWith(`/projects/${segment}`) ? pathname.slice(`/projects/${segment}`.length) : '';
    router.replace(`/projects/${current.slug}${rest}${typeof window === 'undefined' ? '' : window.location.search}`);
  }, [current, segment, pathname, router]);

  if (lookup.isPending) return <LoadingBlock label="Opening the project" />;
  if (lookup.isError || !current) {
    return (
      <div role="alert" className="mx-auto max-w-md space-y-3 py-16 text-center">
        <h1 className="text-lg font-bold">This project could not be found</h1>
        <p className="text-sm text-muted-foreground">The address may be wrong, or you may not be on this project.</p>
        <Link href="/projects" className="pcpc-btn pcpc-btn-primary inline-flex min-h-11">All projects</Link>
      </div>
    );
  }
  // On the way to the current address.
  if (current.slug !== segment) return <LoadingBlock label="Opening the project" />;
  return (
    <ProjectRouteProvider value={current}>
      <PhaseNotice projectId={current.id} />
      {children}
    </ProjectRouteProvider>
  );
}
