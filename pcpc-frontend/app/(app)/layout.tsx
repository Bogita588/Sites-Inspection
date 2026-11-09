'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useEffect, type ReactNode } from 'react';

import { AppShell } from '@/components/shell/AppShell';
import { LoadingBlock } from '@/components/ui/Spinner';
import { useSession } from '@/lib/session';

/** Everything inside (app) needs a signed-in user. Anyone else is sent to sign in, then brought back. */
export default function AppLayout({ children }: { children: ReactNode }) {
  const { session, isLoading } = useSession();
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (isLoading || session) return;
    router.replace(pathname === '/projects' ? '/login' : `/login?next=${encodeURIComponent(pathname)}`);
  }, [isLoading, session, pathname, router]);

  if (isLoading || !session) return <LoadingBlock label="Checking your session" />;
  return <AppShell>{children}</AppShell>;
}
