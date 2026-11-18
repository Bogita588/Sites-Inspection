import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { NewInstructionDialog } from '@/components/inspection/NewInstructionDialog';
import { NewObservationDialog } from '@/components/inspection/NewObservationDialog';
import { NewSuggestionDialog } from '@/components/suggestions/NewSuggestionDialog';

URL.createObjectURL = vi.fn(() => 'blob:preview');
URL.revokeObjectURL = vi.fn();
const user = () => userEvent.setup({ delay: null });

describe('saving several observations in one sitting', () => {
  it('saves, keeps the dialog open with the place and discipline, clears the finding, and counts', async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    const onClose = vi.fn();
    const u = user();
    render(<NewObservationDialog disciplines={[]} siteVisits={[]} onSave={onSave} onClose={onClose} />);
    await u.type(screen.getByLabelText(/Finding Description/), 'Honeycombing at C4');
    await u.type(screen.getByLabelText(/Location on Site/), 'Block A, Level 2');
    await u.click(screen.getByRole('button', { name: 'Save and add another' }));
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByLabelText(/Finding Description/)).toHaveValue('');
    expect(screen.getByLabelText(/Location on Site/)).toHaveValue('Block A, Level 2');
    expect(screen.getByRole('status')).toHaveTextContent('1 observation saved in this sitting');
    await u.type(screen.getByLabelText(/Finding Description/), 'Exposed rebar at C5');
    await u.click(screen.getByRole('button', { name: 'Save and add another' }));
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(2));
    expect(screen.getByRole('status')).toHaveTextContent('2 observations saved');
    expect(screen.getByRole('button', { name: 'Done' })).toBeInTheDocument();
  });

  it('keeps everything typed when a save fails, and does not count it', async () => {
    const onSave = vi.fn().mockRejectedValue(new Error('no'));
    const u = user();
    render(<NewObservationDialog disciplines={[]} siteVisits={[]} onSave={onSave} onClose={() => {}} />);
    await u.type(screen.getByLabelText(/Finding Description/), 'Honeycombing at C4');
    await u.click(screen.getByRole('button', { name: 'Save and add another' }));
    await waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(screen.getByLabelText(/Finding Description/)).toHaveValue('Honeycombing at C4');
    expect(screen.getByRole('status')).toHaveTextContent('');
  });

  it('does not offer it when an observation is being edited', () => {
    render(<NewObservationDialog mode="edit" disciplines={[]} siteVisits={[]} onSave={vi.fn()} onClose={() => {}} />);
    expect(screen.queryByRole('button', { name: 'Save and add another' })).not.toBeInTheDocument();
  });

  it('the plain save still closes the dialog', async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    const onClose = vi.fn();
    const u = user();
    render(<NewObservationDialog disciplines={[]} siteVisits={[]} onSave={onSave} onClose={onClose} />);
    await u.type(screen.getByLabelText(/Finding Description/), 'Honeycombing at C4');
    await u.click(screen.getByRole('button', { name: 'Save Observation' }));
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  });
});

describe('writing several instructions for one finding', () => {
  it('keeps the observation, type and deadline, clears the text, and counts', async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    const u = user();
    render(<NewInstructionDialog disciplines={[]} organisations={[]} siteVisits={[]} observations={[]} initialObservationId="obs-1" onSave={onSave} onClose={() => {}} />);
    await u.selectOptions(screen.getByLabelText(/What is it for/), 'work_sequence');
    await u.type(screen.getByLabelText(/Detailed Technical Directive/), 'Break out and recast the column');
    await u.click(screen.getByRole('button', { name: 'Issue and add another' }));
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave.mock.calls[0]![0]).toMatchObject({ observationId: 'obs-1', body: 'Break out and recast the column' });
    expect(screen.getByLabelText(/Detailed Technical Directive/)).toHaveValue('');
    await u.type(screen.getByLabelText(/Detailed Technical Directive/), 'Submit the test results');
    await u.click(screen.getByRole('button', { name: 'Issue and add another' }));
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(2));
    expect(onSave.mock.calls[1]![0]).toMatchObject({ observationId: 'obs-1', instructionType: onSave.mock.calls[0]![0].instructionType, dueDate: onSave.mock.calls[0]![0].dueDate });
    expect(screen.getByRole('status')).toHaveTextContent('2 instructions saved');
  });
});

describe('writing several suggestions', () => {
  it('keeps the place and clears the text', async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    const u = user();
    render(<NewSuggestionDialog onBehalf={false} siteVisits={[]} onSave={onSave} onClose={() => {}} />);
    await u.type(screen.getByLabelText(/suggestion/i, { selector: 'textarea' }), 'Add a drainage channel');
    await u.click(screen.getByRole('button', { name: 'Save and add another' }));
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(screen.getByLabelText(/suggestion/i, { selector: 'textarea' })).toHaveValue('');
    expect(screen.getByRole('status')).toHaveTextContent('1 suggestion saved');
  });
});
