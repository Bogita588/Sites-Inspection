import type { Metadata } from 'next';

import { GuestPage } from '@/components/guest/GuestPage';

// The address is a key to one person's page: never indexed, and never passed on to other sites.
export const metadata: Metadata = { title: 'Your inspection page', robots: { index: false, follow: false }, referrer: 'no-referrer' };

export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <GuestPage token={token} />;
}
