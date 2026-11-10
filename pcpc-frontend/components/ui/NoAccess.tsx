import Link from 'next/link';

import { EmptyState } from '@/components/ui/EmptyState';

export function NoAccess({ what = 'this page' }: { what?: string }) {
  return (
    <EmptyState title="You do not have access" action={<Link href="/projects" className="pcpc-btn pcpc-btn-secondary min-h-11 text-sm">Back to projects</Link>}>
      Your role does not include {what}. If you think it should, ask an administrator.
    </EmptyState>
  );
}
