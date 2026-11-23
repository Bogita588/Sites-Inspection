'use client';

import { useState } from 'react';

import { Icon } from '@/components/ui/Icon';
import { PhotoField } from '@/components/ui/PhotoField';
import { SavedNote } from '@/components/ui/SavedNote';
import { SketchField } from '@/components/ui/SketchField';
import type { Discipline, Observation, SiteVisit } from '@/types/view';

export interface ObservationFormData {
  description: string;
  disciplineId: string;
  locationText?: string;
  siteVisitId?: string;
  photos?: File[];
  /** Only when a record of a closed inspection is edited. */
  reason?: string;
}

interface Props {
  /** "create" logs a new observation. "edit" changes a saved one: the observation is marked as edited. */
  mode?: 'create' | 'edit';
  disciplines: Discipline[];
  /** The discipline a new observation starts with: the author's own. The author can choose another, or none. */
  defaultDisciplineId?: string;
  /** The inspections an observation can be linked to (the open ones). */
  siteVisits: SiteVisit[];
  /** From a Site Instruction Manual page, the inspection is already chosen and cannot be changed. On the Observations page it is left open to choose. */
  fixedVisitId?: string;
  /** The observation being edited. */
  observation?: Observation;
  /** The observation belongs to a closed inspection: a reason is required to change it. */
  requireReason?: boolean;
  /** Saves, or throws. The dialog closes only when it succeeds, and keeps everything typed when it does not. */
  onSave: (data: ObservationFormData) => Promise<void>;
  onClose: () => void;
}

/**
 * The one dialog for logging or editing an observation: used on the Observations page and on a Site Instruction Manual page, so it
 * looks and works the same in both. The only difference is the link to the inspection: fixed from a page, open to choose elsewhere.
 */
export function NewObservationDialog({ mode = 'create', disciplines, defaultDisciplineId = '', siteVisits, fixedVisitId, observation, requireReason = false, onSave, onClose }: Props) {
  const editing = mode === 'edit';
  const [description, setDescription] = useState(observation?.description ?? '');
  const [disciplineId, setDisciplineId] = useState(observation ? (observation.disciplineId ?? '') : defaultDisciplineId);
  const [locationText, setLocationText] = useState(observation?.locationText ?? '');
  const [visitId, setVisitId] = useState(fixedVisitId ?? observation?.siteVisitId ?? '');
  const [photos, setPhotos] = useState<File[]>([]);
  // Sketches are images like the photos and go up with them, so the record sees one list of files.
  const [sketches, setSketches] = useState<File[]>([]);
  const [reason, setReason] = useState('');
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
    if (description.trim().length < 3) return setProblem('Describe what you saw.');
    if (editing && requireReason && reason.trim().length < 3) return setProblem('This inspection is closed. Say why you are changing the record.');
    setProblem(null);
    setSaving(true);
    try {
      await onSave({
        description: description.trim(),
        disciplineId,
        ...(locationText.trim() ? { locationText: locationText.trim() } : {}),
        ...(!editing && visitId ? { siteVisitId: visitId } : {}),
        ...(!editing && photos.length + sketches.length > 0 ? { photos: [...photos, ...sketches] } : {}),
        ...(editing && reason.trim() ? { reason: reason.trim() } : {}),
      });
      if (again) {
        // The discipline, inspection and place stay: the next finding is usually from the same walk.
        setDescription('');
        setPhotos([]);
        setSketches([]);
        setSaved((count) => count + 1);
        document.getElementById('observation-description')?.focus();
      } else onClose();
    } catch {
      // The page has already said why. The form stays open so nothing typed is lost.
    } finally {
      setSaving(false);
    }
  }

  const lockedVisit = fixedVisitId ? siteVisits.find((visit) => visit.id === fixedVisitId) : undefined;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 backdrop-blur-xs sm:p-6" role="dialog" aria-modal="true" aria-label={editing ? 'Edit Site Observation' : 'Log Site Observation'}>
      <div className="pcpc-card flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden border border-border bg-card shadow-lg">
        <div className="flex items-center justify-between border-b border-border bg-sunken/40 p-4">
          <div className="flex items-center gap-2">
            <Icon name="camera" className="size-5 text-primary" />
            <h3 className="font-bold text-foreground">{editing ? 'Edit Site Observation' : 'Log Site Observation'}</h3>
          </div>
          <button type="button" aria-label="Close" onClick={onClose} className="flex size-11 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground">
            <Icon name="close" className="size-5" />
          </button>
        </div>

        <form onSubmit={submit} noValidate className="space-y-4 overflow-y-auto p-4 sm:p-6">
          <div>
            <p id="new-observation-discipline" className="pcpc-eyebrow mb-1 block">Discipline (optional, tap again to clear)</p>
            <div role="group" aria-labelledby="new-observation-discipline" className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {disciplines.map((entry) => (
                <button
                  key={entry.id}
                  type="button"
                  aria-pressed={disciplineId === entry.id}
                  onClick={() => setDisciplineId(disciplineId === entry.id ? '' : entry.id)}
                  className={`rounded-md border px-3 py-2 text-left text-xs font-semibold transition-colors ${disciplineId === entry.id ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card text-foreground hover:bg-accent'}`}
                >
                  <span className="block font-bold">{entry.code}</span>
                  <span className="block truncate text-xs opacity-80">{entry.name}</span>
                </button>
              ))}
            </div>
          </div>

          <div>
            <label htmlFor="observation-description" className="pcpc-eyebrow mb-1 block">Finding Description *</label>
            <textarea
              id="observation-description"
              rows={3}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder="Record factual condition observed on site (e.g. cover block spacing, honeycombing, conduit routing)..."
              className="pcpc-input h-auto py-2 text-xs"
            />
          </div>

          <div>
            <label htmlFor="observation-location" className="pcpc-eyebrow mb-1 block">Location on Site</label>
            <input id="observation-location" type="text" value={locationText} onChange={(event) => setLocationText(event.target.value)} placeholder="e.g. Block A, 4th Floor Slab, Grid B3-B5" className="pcpc-input mb-1.5 text-xs" />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {!editing && (
              <div>
                <label htmlFor="observation-visit" className="pcpc-eyebrow mb-1 block">Link to Site Visit</label>
                <select id="observation-visit" value={visitId} disabled={Boolean(fixedVisitId)} onChange={(event) => setVisitId(event.target.value)} className="pcpc-input text-xs disabled:opacity-70">
                  <option value="">Standalone (Not on official visit)</option>
                  {siteVisits.map((visit) => (
                    <option key={visit.id} value={visit.id}>{`${visit.reference} - ${visit.purpose.slice(0, 30)}...`}</option>
                  ))}
                </select>
                {lockedVisit && <p className="mt-1 text-xs italic text-muted-foreground">This observation goes on this page.</p>}
              </div>
            )}
          </div>

          {!editing && <PhotoField label="Photo evidence (optional)" files={photos} onChange={setPhotos} hint="Take photos with the camera or choose several from the gallery." />}

          {!editing && <SketchField files={sketches} onChange={setSketches} hint="Draw what you saw with a finger or a pen, or add a photo of it to the board and sketch over it." />}

          {editing && requireReason && (
            <div>
              <label htmlFor="observation-reason" className="pcpc-eyebrow mb-1 block">Why are you changing it? *</label>
              <textarea id="observation-reason" rows={2} value={reason} onChange={(event) => setReason(event.target.value)} className="pcpc-input h-auto py-2 text-xs" />
              <p className="mt-1 text-xs italic text-muted-foreground">This inspection is closed. A reason is kept with the change.</p>
            </div>
          )}
          {editing && !requireReason && <p className="text-xs italic text-muted-foreground">The observation is marked as edited, and the change is recorded.</p>}

          {problem && <p role="alert" className="text-xs text-danger">{problem}</p>}
          {!editing && <SavedNote count={saved} what={saved === 1 ? 'observation' : 'observations'} />}

          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border pt-3">
            <button type="button" onClick={onClose} className="pcpc-btn pcpc-btn-secondary text-xs">{saved > 0 ? 'Done' : 'Cancel'}</button>
            {!editing && <button type="button" disabled={saving} onClick={() => void save(true)} className="pcpc-btn pcpc-btn-secondary text-xs disabled:opacity-60">Save and add another</button>}
            <button type="submit" disabled={saving} className="pcpc-btn pcpc-btn-primary text-xs disabled:opacity-60">
              {saving ? 'Saving...' : editing ? 'Save changes' : 'Save Observation'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
