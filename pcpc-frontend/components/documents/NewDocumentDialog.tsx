'use client';

import { useState } from 'react';

import { FilePicker } from '@/components/ui/FilePicker';
import { Field } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Modal';
import { DOCUMENT_CATEGORY_LABEL } from '@/lib/format';
import { errorMessage } from '@/lib/errors';
import { useCreateDocument, useUploadEvidence } from '@/lib/queries';
import { useSave } from '@/lib/use-save';
import type { DocumentCategory, Visibility } from '@/types/api';
import type { Discipline } from '@/types/view';

const CATEGORIES = Object.keys(DOCUMENT_CATEGORY_LABEL) as DocumentCategory[];

export function NewDocumentDialog({ projectId, disciplines, onClose, onCreated }: { projectId: string; disciplines: Discipline[]; onClose: () => void; onCreated: (documentId: string) => void }) {
  const save = useSave();
  const create = useCreateDocument(projectId);
  const upload = useUploadEvidence(projectId);
  const [category, setCategory] = useState<DocumentCategory>('specification');
  const [title, setTitle] = useState('');
  const [disciplineId, setDisciplineId] = useState('');
  const [visibility, setVisibility] = useState<Visibility>('contractor');
  const [revisionLabel, setRevisionLabel] = useState('A');
  const [file, setFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (saving || !file || title.trim().length < 3) return;
    setSaving(true);
    try {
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
        <Field label="Title" required>
          <input value={title} onChange={(e) => setTitle(e.target.value)} className="pcpc-input" autoComplete="off" required minLength={3} maxLength={200} />
        </Field>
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
        <FilePicker label="File" required file={file} onChange={setFile} hint="PDF, Word, Excel, text or image, up to 25 MB. Export CAD drawings to PDF." />
        <div className="flex justify-end gap-2 border-t border-border pt-4">
          <button type="button" onClick={onClose} className="pcpc-btn pcpc-btn-secondary min-h-11">Cancel</button>
          <button type="submit" disabled={saving || !file || title.trim().length < 3} className="pcpc-btn pcpc-btn-primary min-h-11 disabled:opacity-60">
            {saving ? 'Uploading\u2026' : 'Add document'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
