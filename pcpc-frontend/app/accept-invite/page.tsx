import type { Metadata } from 'next';
import { Suspense } from 'react';

import SetPasswordForm from '@/components/SetPasswordForm';

export const metadata: Metadata = { title: 'Accept invitation' };

export default function Page() {
  return (
    <Suspense fallback={null}>
      <SetPasswordForm mode="invite" />
    </Suspense>
  );
}
