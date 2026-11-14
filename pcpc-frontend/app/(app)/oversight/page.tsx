'use client';

import { OversightScreen } from '@/components/oversight/OversightScreen';
import { NoAccess } from '@/components/ui/NoAccess';
import { canViewOversight } from '@/lib/portal';
import { useSession } from '@/lib/session';

export default function OversightPage() {
  const { session } = useSession();
  if (!canViewOversight(session)) return <NoAccess what="the management view" />;
  return <OversightScreen />;
}
