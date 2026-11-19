'use client';

import { useState } from 'react';

import { Field } from '@/components/ui/Field';
import { Icon } from '@/components/ui/Icon';
import type { ApiOrganisation } from '@/types/api';

interface Props {
  /** "Client" or "Contractor": the label, and the words on the buttons. */
  kind: 'client' | 'contractor';
  required?: boolean;
  /** The organisations of this kind to choose from. */
  options: ApiOrganisation[];
  value: string;
  onChange: (id: string) => void;
  /** Creates the organisation and returns its id. A failure has already been shown to the person; it is thrown again so the form stays as it is. */
  onCreate: (name: string) => Promise<string>;
  /** Shown when the person may not add organisations, so the add button is left out. */
  mayCreate: boolean;
}

const WORDS = {
  client: { label: 'Client', choose: 'Choose the client', aria: 'Client organisation', add: 'Client not listed? Add a new client', placeholder: 'Client organisation name', save: 'Save client', short: 'client' },
  contractor: { label: 'Contractor', choose: 'Choose the contractor (optional)', aria: 'Contractor organisation', add: 'Contractor not listed? Add a new contractor', placeholder: 'Contractor organisation name', save: 'Save contractor', short: 'contractor' },
} as const;

/** A list of organisations of one kind, with a button to add one that is missing. Used for the client and the contractor on a new project. */
export function OrganisationChooser({ kind, required, options, value, onChange, onCreate, mayCreate }: Props) {
  const words = WORDS[kind];
  const [adding, setAdding] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  async function save() {
    const name = (adding ?? '').trim();
    if (name.length < 2) return setProblem(`Type the ${words.short} organisation’s name.`);
    setProblem(null);
    try {
      onChange(await onCreate(name));
      setAdding(null);
    } catch {
      // The reason was shown (for example: that organisation already exists).
    }
  }

  return (
    <Field label={words.label} {...(required ? { required } : {})}>
      {adding === null ? (
        <>
          <select aria-label={words.aria} value={value} onChange={(e) => onChange(e.target.value)} className="pcpc-input">
            <option value="">{words.choose}</option>
            {options.map((organisation) => <option key={organisation.id} value={organisation.id}>{organisation.name}</option>)}
          </select>
          {mayCreate && (
            <button type="button" onClick={() => setAdding('')} className="pcpc-btn pcpc-btn-secondary mt-2 min-h-11 w-full gap-2 text-sm">
              <Icon name="plus" className="size-4" />
              {words.add}
            </button>
          )}
        </>
      ) : (
        <>
          <input value={adding} onChange={(e) => setAdding(e.target.value)} className="pcpc-input" autoComplete="off" placeholder={words.placeholder} />
          {problem && <span role="alert" className="mt-1 block text-xs font-semibold text-danger">{problem}</span>}
          <span className="mt-2 flex gap-2">
            <button type="button" onClick={() => void save()} className="pcpc-btn pcpc-btn-primary min-h-11 flex-1 text-sm">{words.save}</button>
            <button type="button" onClick={() => { setAdding(null); setProblem(null); }} className="pcpc-btn pcpc-btn-secondary min-h-11 flex-1 text-sm">Cancel</button>
          </span>
        </>
      )}
    </Field>
  );
}
