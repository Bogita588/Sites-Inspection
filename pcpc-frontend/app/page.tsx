import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';

import { ACCESS_COOKIE_NAME } from '@/lib/cookies';

export const dynamic = 'force-dynamic';

/**
 * The root has no content. The server decides where to send you, so there is no "loading" screen
 * to get stuck on: with a session cookie you go to your projects, otherwise to sign in.
 * (If only the long-lived refresh cookie is left, the sign-in page recovers the session by itself.)
 */
export default async function Home() {
  const store = await cookies();
  redirect(store.has(ACCESS_COOKIE_NAME) ? '/projects' : '/login');
}
