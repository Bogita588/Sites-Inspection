'use client';

import Link from 'next/link';

import { AlertSettings } from '@/components/admin/AlertSettings';
import { EmailSenderSettings } from '@/components/admin/EmailSenderSettings';
import { EmailSwitch } from '@/components/admin/EmailSwitch';
import { NoAccess } from '@/components/ui/NoAccess';
import { canDo, isAdmin } from '@/lib/portal';
import { useSession } from '@/lib/session';

/** System settings. The email switch and the alerts. */
export default function SettingsPage() {
  const { session } = useSession();
  if (!isAdmin(session) || !canDo(session, 'settings:view')) return <NoAccess what="administration" />;
  return (
    <>
      <p className="text-sm"><Link href="/administration" className="text-info hover:underline">Administration</Link></p>
      <h1 className="mt-1 mb-5 text-xl md:text-2xl">Settings</h1>
      <EmailSwitch />
      <EmailSenderSettings />
      <AlertSettings />
      <p className="mt-4 text-sm"><Link href="/administration/emails" className="text-info hover:underline">See the email log</Link></p>
    </>
  );
}
