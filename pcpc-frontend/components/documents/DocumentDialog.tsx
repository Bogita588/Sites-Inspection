'use client';

import { useState } from 'react';

import { Badge } from '@/components/ui/Badge';
import { Field } from '@/components/ui/Field';
import { FilePicker } from '@/components/ui/FilePicker';
import { Modal } from '@/components/ui/Modal';
import { LoadingBlock } from '@/components/ui/Spinner';
import type { Directory } from '@/lib/directory';
import { errorMessage } from '@/lib/errors';
import { describeSize } from '@/lib/image';
import { DOCUMENT_CATEGORY_LABEL, REVISION_STATUS_LABEL, REVISION_STATUS_TONE, formatDateTime } from '@/lib/format';
import { fetchDownloadLink, useAddRevision, useAttachments, useDecideRevision, useDocument, useUploadEvidence } from '@/lib/queries';
import { useSave } from '@/lib/use-save';
import type { ApiAttachment, ApiDocumentRevision } from '@/types/api';
import type { Discipline } from '@/types/view';

interface Props {
  projectId: string;
  documentId: string;
  directory: Directory | undefined;
  disciplines: Discipline[];
  canUpload: boolean;
  canManage: boolean;
  onClose: () => void;
}

const revisionName = (r: Pick<ApiDocumentRevision, 'revisionLabel' | 'revisionNumber'>) => (r.revisionLabel ? `Revision ${r.revisionLabel}` : `Revision ${r.revisionNumber}`);

export function DocumentDialog({ projectId, documentId, directory, disciplines, canUpload, canManage, onClose }: Props) {
  const document = useDocument(projectId, documentId);
  const save = useSave();
  const addRevision = useAddRevision(projectId);
  const upload = useUploadEvidence(projectId);
  const [newLabel, setNewLabel] = useState('');
  const [newFile, setNewFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);

  const doc = document.data;
  const revisions = [...(doc?.revisions ?? [])].sort((a, b) => b.revisionNumber - a.revisionNumber);
  const discipline = disciplines.find((d) => d.id === doc?.disciplineId);

  async function submitRevision(event: React.FormEvent) {
    event.preventDefault();
    if (saving || !newFile || !doc) return;
    setSaving(true);
    try {
      await save(async () => {
        const revision = await addRevision.mutateAsync({ documentId: doc.id, revisionLabel: newLabel.trim() || undefined });
        try {
          await upload.mutateAsync({ entityType: 'document_revision', entityId: revision.id, file: newFile });
        } catch (error) {
          return { warning: `${revisionName(revision)} was created, but the file did not upload. ${errorMessage(error)} Upload it from the revision below.` };
        }
      }, 'New revision added. It is waiting for review.');
      setNewLabel('');
      setNewFile(null);
    } catch {
      // The reason was shown. Nothing is cleared.
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal title={doc ? `${doc.reference} \u00b7 ${doc.title}` : 'Document'} onClose={onClose} wide>
      {document.isPending ? (
        <LoadingBlock label="Loading document" />
      ) : document.isError || !doc ? (
        <p className="text-sm">This document could not be loaded. It may have been removed, or you may not have access to it.</p>
      ) : (
        <div className="space-y-5">
          <p className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            <Badge>{DOCUMENT_CATEGORY_LABEL[doc.category]}</Badge>
            {discipline && <span>{discipline.name}</span>}
            <span>&middot; added by {directory?.person(doc.createdBy).fullName ?? 'Unknown user'}, {formatDateTime(doc.createdAt)}</span>
          </p>

          <section aria-label="In force" className="rounded-md border border-border bg-sunken/40 p-3 text-sm">
            <p className="pcpc-eyebrow mb-1">In force</p>
            {doc.currentRevision ? (
              <p>
                <strong>{revisionName(doc.currentRevision)}</strong> is the approved revision
                {doc.currentRevision.decidedAt && <> (approved {formatDateTime(doc.currentRevision.decidedAt)})</>}.
              </p>
            ) : (
              <p className="text-muted-foreground">No revision has been approved yet. Do not work from this document until one is.</p>
            )}
          </section>

          <section aria-label="Revisions" className="space-y-3">
            <h3 className="pcpc-eyebrow">Revisions</h3>
            {revisions.map((revision) => (
              <RevisionCard key={revision.id} projectId={projectId} documentId={doc.id} revision={revision} directory={directory} canUpload={canUpload} canManage={canManage} />
            ))}
          </section>

          {canUpload && (
            <section aria-label="New revision" className="rounded-md border border-border p-3">
              <h3 className="pcpc-eyebrow mb-3">Add a new revision</h3>
              <form onSubmit={submitRevision} className="space-y-3">
                <Field label="Revision" hint="For example B. The current revision stays in force until the new one is approved.">
                  <input value={newLabel} onChange={(e) => setNewLabel(e.target.value)} className="pcpc-input" autoComplete="off" maxLength={40} />
                </Field>
                <FilePicker label="File" required file={newFile} onChange={setNewFile} />
                <div className="flex justify-end">
                  <button type="submit" disabled={saving || !newFile} className="pcpc-btn pcpc-btn-primary min-h-11 disabled:opacity-60">
                    {saving ? 'Uploading\u2026' : 'Add revision'}
                  </button>
                </div>
              </form>
            </section>
          )}
        </div>
      )}
    </Modal>
  );
}

function RevisionCard({ projectId, documentId, revision, directory, canUpload, canManage }: { projectId: string; documentId: string; revision: ApiDocumentRevision; directory: Directory | undefined; canUpload: boolean; canManage: boolean }) {
  const save = useSave();
  const files = useAttachments(projectId, 'document_revision', revision.id);
  const upload = useUploadEvidence(projectId);
  const decide = useDecideRevision(projectId);
  const [comment, setComment] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);

  const stored = (files.data ?? []).filter((f) => f.status === 'uploaded');
  const forReview = revision.status === 'for_review';

  async function run(work: () => Promise<void>, success: string): Promise<boolean> {
    if (busy) return false;
    setBusy(true);
    try {
      await save(work, success);
      return true;
    } catch {
      return false;
    } finally {
      setBusy(false);
    }
  }

  return (
    <article className="rounded-md border border-border p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="font-bold">{revisionName(revision)}</h4>
        <Badge tone={REVISION_STATUS_TONE[revision.status]}>{REVISION_STATUS_LABEL[revision.status]}</Badge>
      </div>
      <p className="mt-1 text-xs text-muted-foreground">
        Uploaded by {directory?.person(revision.createdBy).fullName ?? 'Unknown user'}, {formatDateTime(revision.createdAt)}
      </p>
      {revision.decidedAt && (
        <p className="mt-1 text-xs text-muted-foreground">
          {revision.status === 'rejected' ? 'Rejected' : 'Decided'} by {directory?.person(revision.decidedBy).fullName ?? 'Unknown user'}, {formatDateTime(revision.decidedAt)}
          {revision.decisionComment && <> &ndash; &ldquo;{revision.decisionComment}&rdquo;</>}
        </p>
      )}

      <div className="mt-3 space-y-2">
        {files.isPending ? (
          <p className="text-xs text-muted-foreground">Loading files&hellip;</p>
        ) : stored.length === 0 ? (
          <p className="text-xs font-semibold text-warning">No file has been uploaded for this revision.</p>
        ) : (
          stored.map((attachment) => <FileRow key={attachment.id} projectId={projectId} attachment={attachment} />)
        )}
      </div>

      {canUpload && forReview && stored.length === 0 && !files.isPending && (
        <div className="mt-3 space-y-2">
          <FilePicker label="Upload the file" file={file} onChange={setFile} />
          <button
            type="button"
            disabled={!file || busy}
            onClick={() => file && void run(async () => void (await upload.mutateAsync({ entityType: 'document_revision', entityId: revision.id, file })), 'File uploaded.').then((ok) => ok && setFile(null))}
            className="pcpc-btn pcpc-btn-primary min-h-11 text-xs disabled:opacity-60"
          >
            {busy ? 'Uploading\u2026' : 'Upload file'}
          </button>
        </div>
      )}

      {canManage && forReview && (
        <div className="mt-3 space-y-2 border-t border-border pt-3">
          <Field label="Comment" hint={stored.length === 0 ? 'Upload the file before approving.' : 'Optional. A rejection should say why.'}>
            <input value={comment} onChange={(e) => setComment(e.target.value)} className="pcpc-input" autoComplete="off" maxLength={2000} />
          </Field>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy || stored.length === 0}
              onClick={() => void run(async () => void (await decide.mutateAsync({ documentId, revisionId: revision.id, decision: 'approve', comment: comment.trim() || undefined })), `${revisionName(revision)} approved. It is now in force.`).then((ok) => ok && setComment(''))}
              className="pcpc-btn pcpc-btn-primary min-h-11 text-xs disabled:opacity-60"
            >
              Approve
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void run(async () => void (await decide.mutateAsync({ documentId, revisionId: revision.id, decision: 'reject', comment: comment.trim() || undefined })), `${revisionName(revision)} rejected.`).then((ok) => ok && setComment(''))}
              className="pcpc-btn pcpc-btn-danger min-h-11 text-xs"
            >
              Reject
            </button>
          </div>
        </div>
      )}
    </article>
  );
}

function FileRow({ projectId, attachment }: { projectId: string; attachment: ApiAttachment }) {
  const save = useSave();
  const [busy, setBusy] = useState(false);

  async function download() {
    if (busy) return;
    setBusy(true);
    try {
      // A fresh short-lived link each time; it is never stored.
      await save(async () => {
        const ticket = await fetchDownloadLink(projectId, attachment.id);
        window.location.assign(ticket.url);
      }, 'Download started.');
    } catch {
      // The reason was shown.
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex items-center gap-3 rounded-md bg-surface p-2">
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold">{attachment.originalFilename}</p>
        <p className="text-2xs text-muted-foreground">{describeSize(attachment.sizeBytes)}</p>
      </div>
      <button type="button" onClick={() => void download()} disabled={busy} className="pcpc-btn pcpc-btn-secondary min-h-11 shrink-0 text-xs disabled:opacity-60">
        Download
      </button>
    </div>
  );
}
