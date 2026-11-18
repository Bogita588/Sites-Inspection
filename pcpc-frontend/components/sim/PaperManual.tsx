'use client';

import { useEffect, useRef, useState } from 'react';

import { PageDetailsDialog, type PageChanges } from '@/components/sim/PageDetailsDialog';
import { AttachmentImage } from '@/components/ui/AttachmentImage';
import { captionFor, FileGallery } from '@/components/ui/FileGallery';
import { Icon } from '@/components/ui/Icon';
import { ImageViewer } from '@/components/ui/ImageViewer';
import { evidenceProblem } from '@/lib/files';
import { canShowInBrowser, describeSize } from '@/lib/image';
import { downloadAttachment } from '@/lib/download';
import { openFile } from '@/lib/open-file';
import { otherFiles, pageLabel, paperPages, pendingFor, pendingProblem, signatoryLine, signedOnLabel, type PendingPage } from '@/lib/paper';
import type { ApiAttachment } from '@/types/api';

interface Props {
  projectId: string;
  /** Everything attached to the inspection itself. */
  files: ApiAttachment[];
  /** May this person file pages right now (they file the manual, and the inspection is open)? */
  canFile: boolean;
  /** Files the pages. Resolves with the positions of the ones that failed: they stay in the tray to be tried again. */
  onFile: (items: PendingPage[]) => Promise<number[]>;
  /** Corrects a filed page. Throws (after telling the person) when it fails. */
  onUpdate: (id: string, changes: PageChanges) => Promise<void>;
}

/** The small picture of a page that is about to be filed. */
function Preview({ file }: { file: File }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!file.type.startsWith('image/') || typeof URL.createObjectURL !== 'function') return;
    const made = URL.createObjectURL(file);
    let live = true;
    // Shown a moment later, from a callback, so the effect itself only subscribes and cleans up.
    void Promise.resolve().then(() => live && setUrl(made));
    return () => {
      live = false;
      URL.revokeObjectURL(made);
    };
  }, [file]);
  return url ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={url} alt="" className="size-16 shrink-0 rounded-md border border-border object-cover" />
  ) : (
    <span className="flex size-16 shrink-0 items-center justify-center rounded-md border border-border bg-surface">
      <Icon name="file" className="size-6 text-muted-foreground" />
    </span>
  );
}

/**
 * The paper Site Instruction Manual, as it was signed on site. At the bottom of the inspection's page: photograph a page or choose it
 * from the gallery, check its number (filled in for you, in order), say who signed it if you want to, and file it. The photos are the
 * source record, and open full size. Nothing here is read by a machine: the paper is what counts.
 */
export function PaperManual({ projectId, files, canFile, onFile, onUpdate }: Props) {
  const camera = useRef<HTMLInputElement>(null);
  const gallery = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<PendingPage[]>([]);
  const [opened, setOpened] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [filing, setFiling] = useState(false);
  const [editing, setEditing] = useState<ApiAttachment | null>(null);
  const [viewing, setViewing] = useState<number | null>(null);

  const pages = paperPages(files);
  const others = otherFiles(files);
  const viewable = pages.filter((page) => canShowInBrowser(page.mimeType));

  function choose(list: FileList | null) {
    if (!list || list.length === 0) return;
    const accepted: File[] = [];
    let first: string | null = null;
    for (const file of Array.from(list)) {
      const issue = evidenceProblem(file);
      if (issue) first ??= `${file.name}: ${issue}`;
      else accepted.push(file);
    }
    setProblem(first);
    if (accepted.length > 0) setPending((current) => [...current, ...pendingFor(accepted, files, current)]);
  }

  const update = (key: string, changes: Partial<PendingPage>) => setPending((current) => current.map((item) => (item.key === key ? { ...item, ...changes } : item)));
  const problems = pending.map((item) => pendingProblem(item));

  async function file() {
    if (filing) return;
    if (problems.some(Boolean)) return setProblem('Check the pages marked in red.');
    setProblem(null);
    setFiling(true);
    try {
      const failed = await onFile(pending);
      setPending((current) => current.filter((_, index) => failed.includes(index)));
    } finally {
      setFiling(false);
    }
  }

  const button = 'pcpc-btn min-h-11 text-sm';
  return (
    <section id="paper-manual" aria-label="Paper manual" className="pcpc-card space-y-4 p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-lg font-bold">
            Paper manual <span className="text-sm font-normal text-muted-foreground">{`(${pages.length} ${pages.length === 1 ? 'page' : 'pages'})`}</span>
          </h2>
          <p className="mt-0.5 max-w-xl text-xs text-muted-foreground">The signed pages of the paper Site Instruction Manual, photographed on site. The photos are the source record.</p>
        </div>
        {canFile && (
          <div className="flex flex-wrap gap-2">
            <input ref={camera} type="file" accept="image/*" capture="environment" className="sr-only" tabIndex={-1} aria-label="Take a photo of a paper page" data-testid="paper-camera" onChange={(event) => { choose(event.target.files); event.target.value = ''; }} />
            <input ref={gallery} type="file" accept="image/*,application/pdf" multiple className="sr-only" tabIndex={-1} aria-label="Choose paper pages from your files" data-testid="paper-files" onChange={(event) => { choose(event.target.files); event.target.value = ''; }} />
            <button type="button" className={`${button} pcpc-btn-primary`} onClick={() => camera.current?.click()}>
              <Icon name="camera" className="size-4" />
              Take photo
            </button>
            <button type="button" className={`${button} pcpc-btn-secondary`} onClick={() => gallery.current?.click()}>
              <Icon name="plus" className="size-4" />
              Upload pages
            </button>
          </div>
        )}
      </div>

      {problem && <p role="alert" className="text-xs text-danger">{problem}</p>}

      {pending.length > 0 && (
        <div className="space-y-2 rounded-lg border border-info/30 bg-info-soft/30 p-3" aria-label="Pages ready to file">
          <p className="text-xs font-bold">{`${pending.length} ${pending.length === 1 ? 'page' : 'pages'} ready to file. Check the number, and say who signed it if you want to.`}</p>
          <ul className="space-y-2">
            {pending.map((item, index) => (
              <li key={item.key} className={`rounded-md border bg-card p-2 ${problems[index] ? 'border-danger/50' : 'border-border'}`}>
                <div className="flex items-center gap-3">
                  <Preview file={item.file} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-bold">{item.file.name}</p>
                    <p className="text-2xs text-muted-foreground">{describeSize(item.file.size)}</p>
                    <label className="mt-1 flex items-center gap-2 text-xs">
                      <span className="font-bold">Page</span>
                      <input type="number" min={1} max={9999} aria-label={`Page number of ${item.file.name}`} className="pcpc-input h-9 w-20" value={item.pageNumber} onChange={(event) => update(item.key, { pageNumber: event.target.value })} />
                    </label>
                  </div>
                  <button type="button" aria-label={`Remove ${item.file.name}`} className="flex size-9 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-surface" onClick={() => setPending((current) => current.filter((entry) => entry.key !== item.key))}>
                    <Icon name="close" className="size-4" />
                  </button>
                </div>
                <button type="button" aria-expanded={opened === item.key} className="mt-2 text-xs font-bold text-info hover:underline" onClick={() => setOpened(opened === item.key ? null : item.key)}>
                  {opened === item.key ? 'Hide who signed it' : 'Who signed it? (optional)'}
                </button>
                {opened === item.key && (
                  <div className="mt-2 grid gap-2 sm:grid-cols-2">
                    <label className="text-xs">
                      <span className="pcpc-eyebrow mb-1 block">Name</span>
                      <input className="pcpc-input h-10" maxLength={120} value={item.signatoryName} onChange={(event) => update(item.key, { signatoryName: event.target.value })} />
                    </label>
                    <label className="text-xs">
                      <span className="pcpc-eyebrow mb-1 block">Organisation</span>
                      <input className="pcpc-input h-10" maxLength={120} value={item.signatoryOrganisation} onChange={(event) => update(item.key, { signatoryOrganisation: event.target.value })} />
                    </label>
                    <label className="text-xs">
                      <span className="pcpc-eyebrow mb-1 block">Role</span>
                      <input className="pcpc-input h-10" maxLength={120} value={item.signatoryRole} onChange={(event) => update(item.key, { signatoryRole: event.target.value })} />
                    </label>
                    <label className="text-xs">
                      <span className="pcpc-eyebrow mb-1 block">Date signed</span>
                      <input type="date" className="pcpc-input h-10" value={item.signedOn} onChange={(event) => update(item.key, { signedOn: event.target.value })} />
                    </label>
                  </div>
                )}
                {problems[index] && <p role="alert" className="mt-1 text-2xs text-danger">{problems[index]}</p>}
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={filing} className={`${button} pcpc-btn-primary disabled:opacity-60`} onClick={() => void file()}>
              {filing ? 'Filing...' : `File ${pending.length === 1 ? 'this page' : `these ${pending.length} pages`}`}
            </button>
            <button type="button" disabled={filing} className={`${button} pcpc-btn-secondary`} onClick={() => setPending([])}>Cancel</button>
          </div>
        </div>
      )}

      {pages.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border px-3 py-6 text-center text-sm text-muted-foreground">
          {canFile ? 'No page has been filed yet. Photograph the first page of the paper manual with Take photo.' : 'No page of the paper manual has been filed for this inspection yet.'}
        </p>
      ) : (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4" aria-label="Pages of the paper manual">
          {pages.map((page) => {
            const showable = canShowInBrowser(page.mimeType);
            const signed = signatoryLine(page);
            const when = signedOnLabel(page.signedOn);
            return (
              <li key={page.id} className="overflow-hidden rounded-lg border border-border bg-card">
                <button
                  type="button"
                  aria-label={`Open ${pageLabel(page).toLowerCase()}`}
                  className="block aspect-[3/4] w-full overflow-hidden bg-surface"
                  onClick={() => (showable ? setViewing(viewable.findIndex((entry) => entry.id === page.id)) : void (page.mimeType.startsWith('image/') ? downloadAttachment(projectId, page.id, page.originalFilename) : openFile(projectId, page.id)))}
                >
                  {showable ? (
                    <AttachmentImage projectId={projectId} attachmentId={page.id} links={page} alt="" className="pointer-events-none size-full object-cover" />
                  ) : (
                    <span className="flex size-full flex-col items-center justify-center gap-1 text-xs font-bold">
                      <Icon name="file" className="size-6 text-muted-foreground" />
                      {page.mimeType === 'application/pdf' ? 'PDF: open' : 'Download'}
                    </span>
                  )}
                </button>
                <div className="space-y-0.5 p-2">
                  <p className="text-sm font-bold">{pageLabel(page)}</p>
                  {signed ? (
                    <p className="text-2xs">{`Signed by ${signed}${when ? `, ${when}` : ''}`}</p>
                  ) : (
                    <p className="text-2xs text-muted-foreground">{when ? `Signed ${when}` : 'Nobody named'}</p>
                  )}
                  {canFile && (
                    <button type="button" aria-label={`Edit details of ${pageLabel(page).toLowerCase()}`} className="pt-1 text-2xs font-bold text-info hover:underline" onClick={() => setEditing(page)}>
                      Edit details
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {others.length > 0 && (
        <div>
          <h3 className="pcpc-eyebrow">Other files on this inspection</h3>
          <FileGallery projectId={projectId} files={others} />
        </div>
      )}

      {viewing !== null && (
        <ImageViewer
          projectId={projectId}
          items={viewable.map((page) => ({ id: page.id, name: pageLabel(page), links: page, takenAt: page.createdAt, sizeBytes: page.sizeBytes, ...(captionFor(page) ? { caption: captionFor(page)! } : {}) }))}
          index={viewing}
          onIndexChange={setViewing}
          onClose={() => setViewing(null)}
        />
      )}
      {editing && <PageDetailsDialog page={editing} onConfirm={(changes) => onUpdate(editing.id, changes)} onClose={() => setEditing(null)} />}
    </section>
  );
}
