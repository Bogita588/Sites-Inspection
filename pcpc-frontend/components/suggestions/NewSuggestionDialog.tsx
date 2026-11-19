'use client';

import { useState } from 'react';

import { Icon } from '@/components/ui/Icon';
import { PhotoField } from '@/components/ui/PhotoField';
import { SavedNote } from '@/components/ui/SavedNote';
import type { SuggestionFormData } from '@/lib/suggestions';
import type { SiteVisit } from '@/types/view';

interface Props {
  /** PLENG staff write on the client's behalf and must say whose suggestion it is. The client writes their own. */
  onBehalf: boolean;
  /** The inspections it can be linked to. Optional: a suggestion can be written at any time. */
  siteVisits: SiteVisit[];
  /** From an inspection's page, the inspection is already chosen. */
  fixedVisitId?: string;
  onSave: (data: SuggestionFormData) => Promise<void>;
  onClose: () => void;
}

/** One dialog for writing a suggestion, on the Suggestions screen and on an inspection's page. */
export function NewSuggestionDialog({ onBehalf, siteVisits, fixedVisitId, onSave, onClose }: Props) {
  const [description, setDescription] = useState('');
  const [locationText, setLocationText] = useState('');
  const [visitId, setVisitId] = useState(fixedVisitId ?? '');
  const [who, setWho] = useState('');
  const [photos, setPhotos] = useState<File[]>([]);
  const [saved, setSaved] = useState(0);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    await save(false);
  }

  /** Saves. With "again", the form stays open for the next one and keeps what the records share. */
  async function save(again: boolean) {
    if (saving) return;
    if (description.trim().length < 3) return setProblem('Describe your suggestion.');
    if (onBehalf && who.trim().length < 2) return setProblem('Say whose suggestion this is.');
    setProblem(null);
    setSaving(true);
    try {
      await onSave({
        description: description.trim(),
        ...(locationText.trim() ? { locationText: locationText.trim() } : {}),
        ...(visitId ? { siteVisitId: visitId } : {}),
        ...(onBehalf ? { onBehalfOfName: who.trim() } : {}),
        ...(photos.length > 0 ? { photos } : {}),
      });
      if (again) {
        setDescription('');
        setPhotos([]);
        setSaved((count) => count + 1);
        document.getElementById('suggestion-description')?.focus();
      } else onClose();
    } catch {
      // The page has already said why. The form stays open so nothing typed is lost.
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 backdrop-blur-xs sm:p-6" role="dialog" aria-modal="true" aria-label="Write a suggestion">
      <div className="pcpc-card flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden border border-border bg-card shadow-lg">
        <div className="flex items-center justify-between border-b border-border bg-sunken/40 p-4">
          <div className="flex items-center gap-2">
            <Icon name="clipboard" className="size-5 text-primary" />
            <h3 className="font-bold text-foreground">Write a suggestion</h3>
          </div>
          <button type="button" aria-label="Close" onClick={onClose} className="flex size-11 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground">
            <Icon name="close" className="size-5" />
          </button>
        </div>

        <form onSubmit={submit} noValidate className="space-y-4 overflow-y-auto p-4 sm:p-6">
          {onBehalf && (
            <div>
              <label htmlFor="suggestion-who" className="pcpc-eyebrow mb-1 block">Whose suggestion is it? *</label>
              <input id="suggestion-who" type="text" value={who} onChange={(event) => setWho(event.target.value)} placeholder="e.g. Mr Otieno, client's representative" className="pcpc-input text-xs" />
            </div>
          )}

          <div>
            <label htmlFor="suggestion-description" className="pcpc-eyebrow mb-1 block">Suggestion *</label>
            <textarea id="suggestion-description" rows={4} value={description} onChange={(event) => setDescription(event.target.value)} placeholder="What would you like considered, and why?" className="pcpc-input h-auto py-2 text-xs" />
          </div>

          <div>
            <label htmlFor="suggestion-location" className="pcpc-eyebrow mb-1 block">Where on site (optional)</label>
            <input id="suggestion-location" type="text" value={locationText} onChange={(event) => setLocationText(event.target.value)} placeholder="e.g. Main entrance, Block A" className="pcpc-input text-xs" />
          </div>

          <div>
            <label htmlFor="suggestion-visit" className="pcpc-eyebrow mb-1 block">Link to an inspection (optional)</label>
            <select id="suggestion-visit" value={visitId} disabled={Boolean(fixedVisitId)} onChange={(event) => setVisitId(event.target.value)} className="pcpc-input text-xs disabled:opacity-70">
              <option value="">Not tied to an inspection</option>
              {siteVisits.map((visit) => (
                <option key={visit.id} value={visit.id}>{`${visit.reference} - ${visit.purpose.slice(0, 30)}`}</option>
              ))}
            </select>
          </div>

          <PhotoField label="Photos (optional)" files={photos} onChange={setPhotos} hint="Take photos with the camera or choose several from the gallery." />

          {problem && <p role="alert" className="text-xs text-danger">{problem}</p>}
          <SavedNote count={saved} what={saved === 1 ? 'suggestion' : 'suggestions'} />

          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border pt-3">
            <button type="button" onClick={onClose} className="pcpc-btn pcpc-btn-secondary text-xs">{saved > 0 ? 'Done' : 'Cancel'}</button>
            <button type="button" disabled={saving} onClick={() => void save(true)} className="pcpc-btn pcpc-btn-secondary text-xs disabled:opacity-60">Save and add another</button>
            <button type="submit" disabled={saving} className="pcpc-btn pcpc-btn-primary text-xs disabled:opacity-60">{saving ? 'Sending...' : 'Send suggestion'}</button>
          </div>
        </form>
      </div>
    </div>
  );
}
