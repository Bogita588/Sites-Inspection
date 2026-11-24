'use client';

import Link from 'next/link';
import { useState } from 'react';

import { RecentlyRemovedRecords } from '@/components/documents/RemoveRecordControls';
import { RecentlyRemoved, TakeDownButton } from '@/components/documents/RemoveFileControls';
import { LoadFailed } from '@/components/inspection/PageStates';
import { AttachmentImage } from '@/components/ui/AttachmentImage';
import { EmptyState } from '@/components/ui/EmptyState';
import { captionFor } from '@/components/ui/FileGallery';
import { ImageViewer, type ViewerItem } from '@/components/ui/ImageViewer';
import { LoadingBlock } from '@/components/ui/Spinner';
import { downloadAttachment } from '@/lib/download';
import { contextOf, FOLDER_LABEL, recordPath } from '@/lib/file-folders';
import { formatDate } from '@/lib/format';
import { canShowInBrowser } from '@/lib/image';
import { openFile } from '@/lib/open-file';
import { useApiSiteVisits, useFileFolders, useFolderFiles, type FolderFilter } from '@/lib/queries';
import type { ApiFolderFile, FileFolderKey } from '@/types/api';

/** The Docs tab: folders that fill themselves from what people attach to records, then the files of the one that is open. */
export function FolderFiles({ projectId, canRemove = false }: { projectId: string; canRemove?: boolean }) {
  const folders = useFileFolders(projectId);
  const [open, setOpen] = useState<FileFolderKey | null>(null);
  const [showRemoved, setShowRemoved] = useState(false);

  if (open) return <FolderView projectId={projectId} folder={open} canRemove={canRemove} onBack={() => setOpen(null)} />;
  if (folders.isPending) return <LoadingBlock label="Loading folders" />;
  if (folders.isError) return <LoadFailed what="folders" onRetry={() => void folders.refetch()} />;

  return (
    <>
    <ul aria-label="Folders" className="grid gap-3 sm:grid-cols-2">
      {folders.data.map((f) => (
        <li key={f.key}>
          <button type="button" onClick={() => setOpen(f.key)} className="pcpc-card flex min-h-16 w-full items-center justify-between gap-3 p-4 text-left">
            <span className="font-bold">{FOLDER_LABEL[f.key]}</span>
            <span className="text-sm text-muted-foreground">{f.count} {f.count === 1 ? 'file' : 'files'}</span>
          </button>
        </li>
      ))}
    </ul>
    {canRemove && (
      <div className="mt-6">
        <button type="button" aria-expanded={showRemoved} onClick={() => setShowRemoved((v) => !v)} className="pcpc-btn min-h-11">Recently removed</button>
        {showRemoved && (
          <div className="mt-3 space-y-4">
            <div><h3 className="pcpc-eyebrow mb-2">Files</h3><RecentlyRemoved projectId={projectId} /></div>
            <div><h3 className="pcpc-eyebrow mb-2">Observations and suggestions</h3><RecentlyRemovedRecords projectId={projectId} /></div>
          </div>
        )}
      </div>
    )}
    </>
  );
}

function FolderView({ projectId, folder, canRemove, onBack }: { projectId: string; folder: FileFolderKey; canRemove: boolean; onBack: () => void }) {
  const [visitId, setVisitId] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [limit, setLimit] = useState(60);
  const [viewing, setViewing] = useState<number | null>(null);
  const filterable = folder === 'observations';
  const visits = useApiSiteVisits(projectId, { enabled: filterable });
  const filter: FolderFilter = filterable ? { ...(visitId ? { visitId } : {}), ...(from ? { from } : {}), ...(to ? { to } : {}) } : {};
  const files = useFolderFiles(projectId, folder, filter, limit);

  const items = files.data?.items ?? [];
  const photos = items.filter((f) => canShowInBrowser(f.mimeType));
  const viewerItems: ViewerItem[] = photos.map((f) => ({ id: f.id, name: f.originalFilename, links: f, takenAt: f.createdAt, sizeBytes: f.sizeBytes, ...(contextOf(f) ? { context: contextOf(f) } : {}), ...(captionFor(f) ? { caption: captionFor(f)! } : {}) }));

  return (
    <section aria-label={FOLDER_LABEL[folder]}>
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <button type="button" onClick={onBack} className="pcpc-btn min-h-11">&larr; All folders</button>
        <h2 className="text-lg font-bold">{FOLDER_LABEL[folder]}</h2>
      </div>

      {filterable && (
        <div className="mb-4 flex flex-wrap gap-2">
          <select value={visitId} onChange={(e) => setVisitId(e.target.value)} aria-label="Inspection" className="pcpc-input w-auto">
            <option value="">All inspections</option>
            {(visits.data ?? []).map((v) => (
              <option key={v.id} value={v.id}>{v.reference}{v.purpose ? ` · ${v.purpose.slice(0, 40)}` : ''}</option>
            ))}
          </select>
          <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="From day" className="pcpc-input w-auto" />
          <input type="date" value={to} onChange={(e) => setTo(e.target.value)} aria-label="To day" className="pcpc-input w-auto" />
        </div>
      )}

      {files.isPending ? (
        <LoadingBlock label="Loading files" />
      ) : files.isError ? (
        <LoadFailed what="files" onRetry={() => void files.refetch()} />
      ) : items.length === 0 ? (
        <EmptyState title="No files here">{filterable && (visitId || from || to) ? 'No file matches these filters.' : 'Files appear here by themselves when they are attached to a record.'}</EmptyState>
      ) : (
        <>
          <ul aria-label="Files" className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {items.map((f) => (
              <FileTile key={f.id} projectId={projectId} file={f} canRemove={canRemove} onOpenPhoto={() => setViewing(photos.findIndex((p) => p.id === f.id))} />
            ))}
          </ul>
          {files.data.total > items.length && (
            <button type="button" onClick={() => setLimit((n) => n + 60)} className="pcpc-btn mt-4 min-h-11">Show more ({items.length} of {files.data.total})</button>
          )}
        </>
      )}
      {viewing !== null && viewerItems.length > 0 && <ImageViewer projectId={projectId} items={viewerItems} index={viewing} onIndexChange={setViewing} onClose={() => setViewing(null)} />}
    </section>
  );
}

function FileTile({ projectId, file, canRemove, onOpenPhoto }: { projectId: string; file: ApiFolderFile; canRemove: boolean; onOpenPhoto: () => void }) {
  const photo = canShowInBrowser(file.mimeType);
  const href = recordPath(projectId, file);
  const context = contextOf(file);
  return (
    <li className="flex flex-col gap-1">
      <button
        type="button"
        aria-label={`${photo ? 'Open photo' : 'Open file'} ${file.originalFilename}`}
        onClick={() => (photo ? onOpenPhoto() : void (file.mimeType.startsWith('image/') ? downloadAttachment(projectId, file.id, file.originalFilename) : openFile(projectId, file.id)))}
        className="aspect-square overflow-hidden rounded-md border border-border bg-surface focus-visible:outline-2 focus-visible:outline-offset-2"
      >
        {photo ? <AttachmentImage projectId={projectId} attachmentId={file.id} links={file} alt="" className="pointer-events-none size-full object-cover" /> : <span className="flex size-full items-center justify-center px-2 text-center text-xs font-bold">{file.originalFilename}</span>}
      </button>
      <p className="text-xs text-muted-foreground">{formatDate(file.createdAt)}</p>
      {href && context ? <Link href={href} className="truncate text-sm font-semibold underline">{context}</Link> : context ? <p className="truncate text-sm font-semibold">{context}</p> : null}
      {canRemove && <TakeDownButton projectId={projectId} fileId={file.id} filename={file.originalFilename} />}
    </li>
  );
}
