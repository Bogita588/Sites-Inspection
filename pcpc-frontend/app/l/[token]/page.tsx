import type { Metadata } from 'next';

import { EmailLinkPage } from '@/components/links/EmailLinkPage';

// The address is a key to one person's copy of an instruction: never indexed, and never passed on to other sites.
export const metadata: Metadata = { title: 'Your instruction', robots: { index: false, follow: false }, referrer: 'no-referrer' };

export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <EmailLinkPage token={token} />;
}
