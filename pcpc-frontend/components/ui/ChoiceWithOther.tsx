'use client';

import { useId, useState } from 'react';

const OTHER = '__other__';

/**
 * A choice that never ties anyone down: the usual options, and "Other" with a box to write their own. The value is the option's key, or the
 * person's own words. The box shows when "Other" is picked, or when the value is not one of the options (an entry opened for editing).
 */
export function ChoiceWithOther({
  label,
  options,
  value,
  onChange,
  required,
  placeholder = 'Write it in your own words',
  emptyLabel = 'Choose…',
  otherLabel = 'Other…',
  id: given,
}: {
  label: string;
  options: { value: string; label: string }[];
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
  placeholder?: string;
  emptyLabel?: string;
  otherLabel?: string;
  id?: string;
}) {
  const generated = useId();
  const id = given ?? generated;
  const known = options.some((option) => option.value === value);
  const [chosenOther, setChosenOther] = useState(false);
  const other = chosenOther || (value !== '' && !known);

  return (
    <div className="space-y-2">
      <label htmlFor={id} className="block text-sm font-bold">
        {label}
        {required && <span aria-hidden="true" className="text-danger"> *</span>}
      </label>
      <select
        id={id}
        className="pcpc-input"
        value={other ? OTHER : value}
        onChange={(event) => {
          const next = event.target.value;
          if (next === OTHER) {
            setChosenOther(true);
            // Keep what was written; a known option picked before is cleared so the box starts empty.
            if (known) onChange('');
          } else {
            setChosenOther(false);
            onChange(next);
          }
        }}
      >
        <option value="">{emptyLabel}</option>
        {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
        <option value={OTHER}>{otherLabel}</option>
      </select>
      {other && (
        <input
          type="text"
          aria-label={`${label}: your own words`}
          className="pcpc-input"
          maxLength={60}
          value={known ? '' : value}
          placeholder={placeholder}
          onChange={(event) => onChange(event.target.value)}
        />
      )}
    </div>
  );
}
