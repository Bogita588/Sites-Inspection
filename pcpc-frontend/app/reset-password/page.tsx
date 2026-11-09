import type { Metadata } from 'next';
import { Suspense } from 'react';

import SetPasswordForm from '@/components/SetPasswordForm';

export const metadata: Metadata = { title: 'Reset password' };

export default function Page() {
  return (
    <Suspense fallback={null}>
      <SetPasswordForm mode="reset" />
    </Suspense>
  );
}
