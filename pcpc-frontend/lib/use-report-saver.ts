'use client';

import { errorMessage } from '@/lib/errors';
import { buildReportChanges, buildReportPayload, type ReportForm } from '@/lib/progress';
import { useReportActions, useUploadEvidence } from '@/lib/queries';
import { useSave } from '@/lib/use-save';
import type { ApiProgressReport } from '@/types/api';

/**
 * Saves a report together with its files: the report first, then each file onto it, then (when asked) sends it. A file that fails
 * never loses the report, and a report whose files did not all arrive is kept as a draft rather than sent incomplete.
 * Returns the report's id. Throws (after telling the person) when the report itself could not be saved.
 */
export function useReportSaver(projectId: string) {
  const actions = useReportActions(projectId);
  const upload = useUploadEvidence(projectId);
  const save = useSave();

  return async function saveReport(existing: ApiProgressReport | null, form: ReportForm, options: { send: boolean }): Promise<string> {
    let reportId = existing?.id ?? '';
    await save(
      async () => {
        let current: ApiProgressReport;
        if (existing) {
          const changes = buildReportChanges(existing, form);
          current = Object.keys(changes).length > 0 ? await actions.update.mutateAsync({ id: existing.id, expectedVersion: existing.version, ...changes }) : existing;
        } else {
          current = await actions.create.mutateAsync(buildReportPayload(form));
        }
        reportId = current.id;

        const failed: string[] = [];
        for (const file of form.files) {
          try {
            await upload.mutateAsync({ entityType: 'progress_report', entityId: current.id, file });
          } catch (error) {
            failed.push(`${file.name} (${errorMessage(error)})`);
          }
        }
        if (failed.length > 0) {
          return { warning: `The report was saved as a draft, but ${failed.length === 1 ? 'a file' : `${failed.length} files`} did not upload, so it was not sent: ${failed.join('; ')}. Open it to add the file again.` };
        }
        if (options.send) await actions.submit.mutateAsync({ id: current.id, expectedVersion: current.version });
      },
      options.send ? 'Report sent to the project manager.' : 'Draft saved.',
    );
    return reportId;
  };
}
