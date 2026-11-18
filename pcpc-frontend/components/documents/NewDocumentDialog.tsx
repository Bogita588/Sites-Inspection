'use client';

import { useState } from 'react';

import { FilesPicker } from '@/components/ui/FilesPicker';
import { Field } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Modal';
import { DOCUMENT_CATEGORY_LABEL } from '@/lib/format';
import { errorMessage } from '@/lib/errors';
import { useCreateDocument, useUploadEvidence } from '@/lib/queries';
import { runPool } from '@/lib/upload-queue';
import { useSave } from '@/lib/use-save';
import type { DocumentCategory, Visibility } from '@/types/api';
import type { Discipline } from '@/types/view';

const CATEGORIES = Object.keys(DOCUMENT_CATEGORY_LABEL) as DocumentCategory[];

/** A document's starting title when several files are added at once: the file name without its extension. */
const titleFromName = (name: string): string => name.replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ').trim();

export function NewDocumentDialog({ projectId, disciplines, onClose, onCreated }: { projectId: string; disciplines: Discipline[]; onClose: () => void; onCreated: (documentId: string) => void }) {
  const save = useSave();
  const create = useCreateDocument(projectId);
  const upload = useUploadEvidence(projectId);
  const [category, setCategory] = useState<DocumentCategory>('specification');
  const [title, setTitle] = useState('');
  const [disciplineId, setDisciplineId] = useState('');
  const [visibility, setVisibility] = useState<Visibility>('contractor');
  const [revisionLabel, setRevisionLabel] = useState('A');
  const [files, setFiles] = useState<File[]>([]);
  // With several files each becomes its own document, and its title can be changed before saving.
  const [titles, setTitles] = useState<Map<File, string>>(new Map());
  const [saving, setSaving] = useState(false);
  const many = files.length > 1;
  const titleOf = (file: File) => (titles.get(file) ?? titleFromName(file.name)).trim();
  const ready = files.length > 0 && (many ? files.every((file) => titleOf(file).length >= 3) : title.trim().length >= 3);

  function changeFiles(next: File[]) {
    setFiles(next);
    setTitles((previous) => new Map(next.map((file) => [file, previous.get(file) ?? titleFromName(file.name)])));
  }

  /** Several files: one document each, three at a time. A file whose document could not be created stays in the list to try again. */
  async function submitMany() {
    const notUploaded: string[] = [];
    let failed: { item: File; error: unknown }[] = [];
    await save(async () => {
      failed = await runPool(files, async (file) => {
        const document = await create.mutateAsync({
          category,
          title: titleOf(file),
          visibility,
          revisionLabel: revisionLabel.trim() || undefined,
          disciplineKey: disciplines.find((d) => d.id === disciplineId)?.key,
        });
        const revision = document.revisions?.[0];
        try {
          if (!revision) throw new Error('The first revision could not be found.');
          await upload.mutateAsync({ entityType: 'document_revision', entityId: revision.id, file });
        } catch {
          notUploaded.push(`${document.reference} (${file.name})`);
        }
      });
      if (failed.length === files.length) throw failed[0]!.error;
      const problems: string[] = [];
      if (failed.length > 0) problems.push(`${failed.length} could not be added: ${failed.map(({ item }) => item.name).join(', ')}. ${errorMessage(failed[0]!.error)}`);
      if (notUploaded.length > 0) problems.push(`Saved without their file, open them to upload it: ${notUploaded.join(', ')}.`);
      if (problems.length > 0) return { warning: `${files.length - failed.length} of ${files.length} documents added. ${problems.join(' ')}` };
    }, () => `${files.length} documents added. They are waiting for review.`);
    return { failed: failed.map(({ item }) => item) };
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (saving || !ready) return;
    setSaving(true);
    try {
      if (many) {
        const { failed } = await submitMany();
        if (failed.length > 0) {
          // One left over becomes an ordinary single document again, with the title it had.
          if (failed.length === 1) setTitle(titleOf(failed[0]!));
          return changeFiles(failed);
        }
        return onClose();
      }
      const file = files[0]!;
      let createdId = '';
      await save(async () => {
        const document = await create.mutateAsync({
          category,
          title: title.trim(),
          visibility,
          revisionLabel: revisionLabel.trim() || undefined,
          disciplineKey: disciplines.find((d) => d.id === disciplineId)?.key,
        });
        createdId = document.id;
        const revision = document.revisions?.[0];
        if (!revision) return { warning: `${document.reference} was saved, but its first revision could not be found. Open it and upload the file.` };
        try {
          await upload.mutateAsync({ entityType: 'document_revision', entityId: revision.id, file });
        } catch (error) {
          return { warning: `${document.reference} was saved, but the file did not upload. ${errorMessage(error)} Open the document and upload it again.` };
        }
      }, 'Document added. It is waiting for review.');
      onClose();
      if (createdId) onCreated(createdId);
    } catch {
      // The reason was shown. The form stays open with everything typed.
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal title="Add document" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        {!many && (
          <Field label="Title" required>
            <input value={title} onChange={(e) => setTitle(e.target.value)} className="pcpc-input" autoComplete="off" required minLength={3} maxLength={200} />
          </Field>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Category" required>
            <select value={category} onChange={(e) => setCategory(e.target.value as DocumentCategory)} className="pcpc-input">
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>{DOCUMENT_CATEGORY_LABEL[c]}</option>
              ))}
            </select>
          </Field>
          <Field label="Discipline">
            <select value={disciplineId} onChange={(e) => setDisciplineId(e.target.value)} className="pcpc-input">
              <option value="">Not specified</option>
              {disciplines.map((d) => (
                <option key={d.id} value={d.id}>{d.name}</option>
              ))}
            </select>
          </Field>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Revision" hint="For example A, B, P1, or 0">
            <input value={revisionLabel} onChange={(e) => setRevisionLabel(e.target.value)} className="pcpc-input" autoComplete="off" maxLength={40} />
          </Field>
          <Field label="Who can see it" required>
            <select value={visibility} onChange={(e) => setVisibility(e.target.value as Visibility)} className="pcpc-input">
              <option value="contractor">Contractor and PLENG</option>
              <option value="internal">PLENG internal only</option>
              <option value="client">Client and PLENG (not the contractor)</option>
              <option value="all_parties">All parties (PLENG, contractor and client)</option>
            </select>
          </Field>
        </div>
        <FilesPicker label={many ? 'Files' : 'File'} required files={files} onChange={changeFiles} hint="PDF, Word, Excel, text or image, up to 25 MB each. Choose several to add one document per file. Export CAD drawings to PDF." />
        {many && (
          <div className="space-y-2">
            <p className="pcpc-eyebrow">Title of each document</p>
            {files.map((file, position) => (
              <input
                key={`${file.name}-${position}`}
                aria-label={`Title for ${file.name}`}
                value={titles.get(file) ?? titleFromName(file.name)}
                onChange={(e) => setTitles((previous) => new Map(previous).set(file, e.target.value))}
                className="pcpc-input text-xs"
                autoComplete="off"
                maxLength={200}
              />
            ))}
          </div>
        )}
        <div className="flex justify-end gap-2 border-t border-border pt-4">
          <button type="button" onClick={onClose} className="pcpc-btn pcpc-btn-secondary min-h-11">Cancel</button>
          <button type="submit" disabled={saving || !ready} className="pcpc-btn pcpc-btn-primary min-h-11 disabled:opacity-60">
            {saving ? 'Uploading\u2026' : many ? `Add ${files.length} documents` : 'Add document'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
