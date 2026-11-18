'use client';

import { useParams, useRouter } from 'next/navigation';
import { useEffect } from 'react';

import { LoadingBlock } from '@/components/ui/Spinner';
import { useProjectId, useProjectPath } from '@/lib/project-route';

/** Field reports now live under Reports. Links written before the move still arrive here and are sent on. */
export default function OldReportLink() {
  const { reportId } = useParams<{ reportId: string }>();
  const path = useProjectPath(useProjectId());
  const router = useRouter();
  useEffect(() => router.replace(path(`/reports/${reportId}`)), [router, path, reportId]);
  return <LoadingBlock label="Opening the report" />;
}
