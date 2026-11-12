'use client';

import { useParams } from 'next/navigation';

import { LoadFailed } from '@/components/inspection/PageStates';
import { SimIndexView } from '@/components/sim/SimIndexView';
import { LoadingBlock } from '@/components/ui/Spinner';
import { useSimPages } from '@/lib/queries';

export default function SimIndexPage() {
  const { projectId } = useParams<{ projectId: string }>();
  const pages = useSimPages(projectId);

  if (pages.isPending) return <LoadingBlock label="Loading the Site Instruction Manual" />;
  if (pages.isError) return <LoadFailed what="the Site Instruction Manual" onRetry={() => void pages.refetch()} />;
  return <SimIndexView projectId={projectId} pages={pages.data} />;
}
