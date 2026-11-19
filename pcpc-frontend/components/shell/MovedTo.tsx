'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect } from 'react';

import { LoadingBlock } from '@/components/ui/Spinner';
import { useProjectId, useProjectPath } from '@/lib/project-route';

function Go({ to }: { to: string }) {
  const router = useRouter();
  const query = useSearchParams().toString();
  const path = useProjectPath(useProjectId());
  useEffect(() => {
    router.replace(`${path(to)}${query ? `?${query}` : ''}`);
  }, [router, path, to, query]);
  return <LoadingBlock label="Opening the Site Instruction Book" />;
}

/** An old address (a bookmark, an emailed link) that now lives inside the Site Instruction Book. Carries the query, so ?open= still opens the record. */
export function MovedTo({ to }: { to: string }) {
  return (
    <Suspense fallback={<LoadingBlock label="Opening the Site Instruction Book" />}>
      <Go to={to} />
    </Suspense>
  );
}
