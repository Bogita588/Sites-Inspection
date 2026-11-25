'use client';

import { useEffect, useId, useMemo, useRef, useState } from 'react';

import { Icon } from '@/components/ui/Icon';
import { SketchPad } from '@/components/ui/SketchPad';
import { describeSize, photoProblem, ACCEPTED_IMAGE_TYPES } from '@/lib/image';
import { INSTRUCTION_TYPE_INFO, INSTRUCTION_TYPES } from '@/lib/instruction-types';
import { setCaption } from '@/lib/photo-caption';
import { MAX_SKETCHES } from '@/lib/sketch';
import { OTHER_TYPE_VALUE, hasOwnType, typeValueOf, isBlank, type LineRules, type SimLine } from '@/lib/sim-lines';
import type { LineStatus } from '@/lib/use-sim-lines';
import { MAX_FILES_AT_ONCE } from '@/lib/upload-queue';
import type { ProjectOrganisation } from '@/types/api';
import type { Discipline, Observation } from '@/types/view';

interface Props {
  line: SimLine;
  number: number;
  rules: LineRules;
  disciplines: Discipline[];
  /** The observations on this page, for an instruction that answers one. */
  observations: Observation[];
  /** The contractors, when there is more than one: a line may go to another than the page's own. */
  contractors: ProjectOrganisation[];
  status: LineStatus | undefined;
  onChange: (patch: Partial<SimLine>) => void;
  onType: (value: string) => void;
  onRemove: () => void;
  onLeave: () => void;
}

/** Large enough to type in on a phone without the browser zooming, smaller from tablets up. */
const field = 'pcpc-input text-base md:text-sm';

function Thumb({ file, onRemove }: { file: File; onRemove: () => void }) {
  const preview = useMemo(() => URL.createObjectURL(file), [file]);
  useEffect(() => () => URL.revokeObjectURL(preview), [preview]);
  return (
    <li className="relative">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={preview} alt={`Attached: ${file.name}`} className="h-16 w-20 rounded-md border border-border bg-white object-cover" />
      <button type="button" aria-label={`Remove ${file.name}`} onClick={onRemove} className="absolute -top-2 -right-2 flex size-8 items-center justify-center rounded-full border border-border bg-card shadow-xs hover:bg-accent">
        <Icon name="close" className="size-4" />
      </button>
    </li>
  );
}

/**
 * One line of the page: what kind of entry it is, what it says, its own sketch and image, and for an instruction the deadline. The
 * rarely used parts (discipline, place, title, which observation it answers, another contractor) sit under More.
 */
export function EntryLine({ line, number, rules, disciplines, observations, contractors, status, onChange, onType, onRemove, onLeave }: Props) {
  const id = useId();
  const imageInput = useRef<HTMLInputElement>(null);
  const [more, setMore] = useState(false);
  const [pad, setPad] = useState<number | null>(null);
  const made = useRef(0);
  // A photo chosen to be drawn on: the sketch board opens with it already on the board.
  const markupInput = useRef<HTMLInputElement>(null);
  const [markup, setMarkup] = useState<File | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const filled = !isBlank(line);
  const attached = line.photos.length + line.sketches.length;

  function pickImages(list: FileList | null) {
    const chosen = Array.from(list ?? []);
    if (chosen.length === 0) return;
    const valid: File[] = [];
    let issue: string | null = null;
    for (const file of chosen) {
      const found = photoProblem(file);
      if (found) issue ??= found;
      else valid.push(file);
    }
    const room = Math.max(0, MAX_FILES_AT_ONCE - line.photos.length);
    if (valid.length > room) issue ??= `Up to ${MAX_FILES_AT_ONCE} images on one line. The first ${room} were added.`;
    setProblem(issue);
    if (valid.length > 0 && room > 0) onChange({ photos: [...line.photos, ...valid.slice(0, room)] });
  }

  const allowedTypes = rules.allowed;
  return (
    <li className="flex gap-2 border-b border-border py-3 last:border-b-0" data-testid="entry-line">
      <span aria-hidden="true" className="w-6 shrink-0 pt-2 text-sm font-bold text-muted-foreground">{`${number}.`}</span>
      <div className="min-w-0 flex-1 space-y-2" role="group" aria-label={`Entry ${number}`} onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) onLeave(); }}>
        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor={`${id}-type`} className="sr-only">{`Kind of entry ${number}`}</label>
          <select id={`${id}-type`} value={typeValueOf(line)} onChange={(event) => onType(event.target.value)} className={`${field} w-full sm:w-auto sm:min-w-52`}>
            {allowedTypes.includes('observation') && <option value="observation">Observation</option>}
            {allowedTypes.includes('suggestion') && <option value="suggestion">Suggestion</option>}
            {allowedTypes.includes('instruction') && (
              <optgroup label="Instruction: what is it for?">
                <option value="instruction:">Instruction, choose what it is for</option>
                {INSTRUCTION_TYPES.map((type) => <option key={type} value={`instruction:${type}`}>{INSTRUCTION_TYPE_INFO[type].label}</option>)}
                <option value={OTHER_TYPE_VALUE}>Other, write what it is for\u2026</option>
              </optgroup>
            )}
          </select>
          {line.kind === 'instruction' && hasOwnType(line) && (
            <input type="text" aria-label={`What entry ${number} is for, in your own words`} maxLength={60} value={line.instructionType} placeholder="What is it for?" onChange={(event) => onChange({ instructionType: event.target.value, typeOther: true })} className={`${field} w-full sm:w-52`} />
          )}
          {line.kind === 'instruction' && (
            <div className="flex w-full items-center gap-2 sm:w-auto">
              <label htmlFor={`${id}-deadline`} className="pcpc-eyebrow">Deadline</label>
              <input id={`${id}-deadline`} type="date" value={line.deadline} onChange={(event) => onChange({ deadline: event.target.value })} className={`${field} flex-1 sm:w-44 sm:flex-none`} />
            </div>
          )}
          {line.kind === 'suggestion' && rules.onBehalf && (
            <div className="flex w-full items-center gap-2 sm:w-auto">
              <label htmlFor={`${id}-behalf`} className="pcpc-eyebrow">For</label>
              <input id={`${id}-behalf`} type="text" value={line.onBehalfOfName} placeholder="Whose suggestion" onChange={(event) => onChange({ onBehalfOfName: event.target.value })} className={`${field} flex-1 sm:w-52 sm:flex-none`} />
            </div>
          )}
        </div>

        <label htmlFor={`${id}-text`} className="sr-only">{`Text of entry ${number}`}</label>
        <textarea
          id={`${id}-text`}
          rows={2}
          value={line.text}
          placeholder={number === 1 || !filled ? 'Write an observation, an instruction or a suggestion' : ''}
          onChange={(event) => onChange({ text: event.target.value })}
          className={`${field} field-sizing-content h-auto min-h-16 py-2`}
        />

        {attached > 0 && (
          <ul className="flex flex-wrap gap-3 pt-1" aria-label={`Images and sketches on entry ${number}`}>
            {line.sketches.map((file, index) => <Thumb key={`s-${file.name}-${index}`} file={file} onRemove={() => onChange({ sketches: line.sketches.filter((_, position) => position !== index) })} />)}
            {line.photos.map((file, index) => <Thumb key={`p-${file.name}-${file.size}-${index}`} file={file} onRemove={() => onChange({ photos: line.photos.filter((_, position) => position !== index) })} />)}
          </ul>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className="pcpc-btn pcpc-btn-secondary min-h-11 flex-1 text-sm sm:flex-none" disabled={line.sketches.length >= MAX_SKETCHES} onClick={() => { made.current += 1; setPad(made.current); }}>
            Add sketch
          </button>
          <input ref={markupInput} type="file" accept="image/*" className="sr-only" tabIndex={-1} aria-label={`Choose a photo to sketch on for entry ${number}`} onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ''; if (file) { made.current += 1; setMarkup(file); setPad(made.current); } }} />
          <button type="button" className="pcpc-btn pcpc-btn-secondary min-h-11 flex-1 text-sm sm:flex-none" disabled={line.sketches.length >= MAX_SKETCHES} onClick={() => markupInput.current?.click()}>
            Sketch on a photo
          </button>
          <input ref={imageInput} type="file" multiple accept={ACCEPTED_IMAGE_TYPES.join(',')} className="sr-only" tabIndex={-1} aria-label={`Choose images for entry ${number}`} onChange={(event) => { pickImages(event.target.files); event.target.value = ''; }} />
          <button type="button" className="pcpc-btn pcpc-btn-secondary min-h-11 flex-1 text-sm sm:flex-none" disabled={line.photos.length >= MAX_FILES_AT_ONCE} onClick={() => imageInput.current?.click()}>
            Attach image
          </button>
          {filled && (
            <>
              <button type="button" aria-expanded={more} onClick={() => setMore((open) => !open)} className="pcpc-btn pcpc-btn-ghost min-h-11 text-sm text-muted-foreground">
                More
                <Icon name="chevron" className={`size-4 ${more ? 'rotate-180' : ''}`} />
              </button>
              <button type="button" aria-label={`Remove entry ${number}`} onClick={onRemove} className="pcpc-btn pcpc-btn-ghost ml-auto min-h-11 text-sm text-muted-foreground">Remove</button>
            </>
          )}
        </div>

        {filled && more && (
          <div className="grid gap-3 rounded-lg border border-border bg-sunken/40 p-3 sm:grid-cols-2" role="group" aria-label={`More about entry ${number}`}>
            {line.kind !== 'suggestion' && (
              <div>
                <label htmlFor={`${id}-discipline`} className="pcpc-eyebrow mb-1 block">Discipline</label>
                <select id={`${id}-discipline`} value={line.disciplineId} onChange={(event) => onChange({ disciplineId: event.target.value })} className={field}>
                  <option value="">Not specified</option>
                  {disciplines.map((entry) => <option key={entry.id} value={entry.id}>{`${entry.code} — ${entry.name}`}</option>)}
                </select>
              </div>
            )}
            {line.kind !== 'instruction' && (
              <div>
                <label htmlFor={`${id}-place`} className="pcpc-eyebrow mb-1 block">Where on the site</label>
                <input id={`${id}-place`} type="text" value={line.locationText} placeholder="For example, Level 3, column C4" onChange={(event) => onChange({ locationText: event.target.value })} className={field} />
              </div>
            )}
            {line.kind === 'instruction' && (
              <>
                <div>
                  <label htmlFor={`${id}-title`} className="pcpc-eyebrow mb-1 block">Title (optional)</label>
                  <input id={`${id}-title`} type="text" value={line.title} placeholder="Left empty, it is taken from the first line" onChange={(event) => onChange({ title: event.target.value })} className={field} />
                </div>
                {observations.length > 0 && (
                  <div>
                    <label htmlFor={`${id}-observation`} className="pcpc-eyebrow mb-1 block">Answers observation</label>
                    <select id={`${id}-observation`} value={line.observationId} onChange={(event) => onChange({ observationId: event.target.value })} className={field}>
                      <option value="">None, a general directive</option>
                      {observations.map((entry) => <option key={entry.id} value={entry.id}>{`${entry.reference} — ${entry.description.slice(0, 40)}`}</option>)}
                    </select>
                  </div>
                )}
                {contractors.length > 1 && (
                  <div>
                    <label htmlFor={`${id}-contractor`} className="pcpc-eyebrow mb-1 block">Contractor for this one</label>
                    <select id={`${id}-contractor`} value={line.organisationId} onChange={(event) => onChange({ organisationId: event.target.value })} className={field}>
                      <option value="">The page&apos;s contractor</option>
                      {contractors.map((entry) => <option key={entry.id} value={entry.id}>{entry.organisationName}</option>)}
                    </select>
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {problem && <p role="alert" className="text-xs font-semibold text-danger">{problem}</p>}
        {filled && status?.state === 'saving' && <p role="status" className="text-xs font-semibold text-muted-foreground">Saving...</p>}
        {filled && status?.state === 'failed' && <p role="alert" className="text-xs font-semibold text-danger">{`Not saved: ${status.message}`}</p>}
        {filled && !status && attached > 0 && <p className="text-xs text-muted-foreground">{`${attached} ${attached === 1 ? 'file' : 'files'}, ${describeSize([...line.photos, ...line.sketches].reduce((sum, file) => sum + file.size, 0))}. Not saved yet.`}</p>}
      </div>
      {pad !== null && (
        <SketchPad
          position={pad}
          {...(markup ? { initialPhoto: markup } : {})}
          onCancel={() => { setPad(null); setMarkup(null); }}
          onDone={(file) => {
            setCaption(file, 'Sketch');
            onChange({ sketches: [...line.sketches, file] });
            setPad(null);
            setMarkup(null);
          }}
        />
      )}
    </li>
  );
}
