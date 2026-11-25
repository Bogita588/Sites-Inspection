import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';

import { ChoiceWithOther } from '@/components/ui/ChoiceWithOther';

const OPTIONS = [{ value: 'routine', label: 'Routine inspection' }, { value: 'emergency', label: 'Emergency inspection' }];

function Harness({ start = '' }: { start?: string }) {
  const [value, setValue] = useState(start);
  return (
    <>
      <ChoiceWithOther label="Kind" options={OPTIONS} value={value} onChange={setValue} />
      <output aria-label="value">{value}</output>
    </>
  );
}

describe('a choice with Other', () => {
  it('picks one of the options without showing a box for the person\'s own words', async () => {
    render(<Harness />);
    await userEvent.selectOptions(screen.getByLabelText('Kind'), 'emergency');
    expect(screen.getByLabelText('value')).toHaveTextContent('emergency');
    expect(screen.queryByLabelText(/your own words/i)).toBeNull();
  });

  it('shows a box on Other, and the value is what the person writes', async () => {
    render(<Harness start="routine" />);
    await userEvent.selectOptions(screen.getByLabelText('Kind'), 'Other…');
    const box = screen.getByLabelText('Kind: your own words');
    expect(box).toHaveValue('');
    expect(screen.getByLabelText('value')).toHaveTextContent('');
    await userEvent.type(box, 'Snag walk');
    expect(screen.getByLabelText('value')).toHaveTextContent('Snag walk');
  });

  it('opens on Other, with the words, when the value is not one of the options', () => {
    render(<Harness start="Pre-handover walk" />);
    expect(screen.getByLabelText('Kind')).toHaveDisplayValue('Other…');
    expect(screen.getByLabelText('Kind: your own words')).toHaveValue('Pre-handover walk');
  });

  it('goes back to an option, and the box goes away', async () => {
    render(<Harness start="Pre-handover walk" />);
    await userEvent.selectOptions(screen.getByLabelText('Kind'), 'routine');
    expect(screen.getByLabelText('value')).toHaveTextContent('routine');
    expect(screen.queryByLabelText(/your own words/i)).toBeNull();
  });
});
