'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';

import { LoadingBlock } from '@/components/ui/Spinner';
import { useSession } from '@/lib/session';

/** The root has no content of its own: send people to their projects, or to sign in. */
export default function Home() {
  const { session, isLoading } = useSession();
  const router = useRouter();

  useEffect(() => {
    if (!isLoading) router.replace(session ? '/projects' : '/login');
  }, [isLoading, session, router]);

  return <LoadingBlock />;
}
