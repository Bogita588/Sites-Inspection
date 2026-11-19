import type { ApiFolderFile, FileFolderKey } from '@/types/api';

export const FOLDER_ORDER: FileFolderKey[] = ['observations', 'instructions', 'reports_contractor', 'reports_clerk_of_works', 'sim_pages', 'suggestions'];

export const FOLDER_LABEL: Record<FileFolderKey, string> = {
  observations: 'Observation photos',
  instructions: 'Instruction files',
  reports_contractor: 'Reports from the contractor',
  reports_clerk_of_works: 'Reports from the Clerk of Works',
  sim_pages: 'Site Instruction Book pages',
  suggestions: 'Suggestions',
};

/** Where a file's record is opened. */
export function recordPath(projectId: string, file: ApiFolderFile): string | null {
  const { type, id, visitId } = file.record;
  const base = `/projects/${projectId}`;
  if (type === 'observation') return `${base}/sim/observations`;
  if (type === 'instruction') return `${base}/sim/instructions`;
  if (type === 'progress_report') return `${base}/reports/${id}`;
  if (type === 'suggestion') return `${base}/sim/suggestions`;
  if (type === 'site_visit') return `${base}/sim/${id}`;
  return visitId ? `${base}/sim/${visitId}` : null;
}

export function contextOf(file: ApiFolderFile): string {
  return [file.record.reference, file.record.label].filter(Boolean).join(' · ');
}
