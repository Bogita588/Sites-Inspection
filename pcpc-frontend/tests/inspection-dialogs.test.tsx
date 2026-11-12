import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { CloseInspectionDialog } from '@/components/sim/CloseInspectionDialog';
import { OpenInspectionDialog } from '@/components/sim/OpenInspectionDialog';
import { OFFERED_VISIT_TYPES, VISIT_TYPE_LABEL } from '@/lib/format';
import type { ProjectMember } from '@/types/api';

vi.setConfig({ testTimeout: 30_000 });
const fill = (element: HTMLElement, value: string) => fireEvent.change(element, { target: { value } });
const user = () => userEvent.setup({ delay: null });

describe('opening an inspection', () => {
  it('offers the six kinds of inspection that exist, with nothing about requests, and defaults to routine', () => {
    render(<OpenInspectionDialog onConfirm={vi.fn()} onClose={() => {}} />);
    const kinds = within(screen.getByLabelText(/^Kind of inspection/)).getAllByRole('option').map((option) => option.getAttribute('value'));
    expect(kinds).toEqual(['routine', 'random', 'stage_inspection', 'emergency', 'follow_up', 'final_inspection']);
    expect(screen.getByLabelText(/^Kind of inspection/)).toHaveDisplayValue('Routine inspection');
    expect(OFFERED_VISIT_TYPES.map((type) => VISIT_TYPE_LABEL[type])).toEqual(['Routine inspection', 'Random / unannounced', 'Stage inspection', 'Emergency inspection', 'Follow-up inspection', 'Final inspection']);
    expect(screen.getByText(/opens at once/i)).toBeInTheDocument();
    expect(screen.queryByText(/request|approval|approve/i)).toBeNull();
  });

  it('needs to know what it is for, and sends nothing without', async () => {
    const onConfirm = vi.fn();
    render(<OpenInspectionDialog onConfirm={onConfirm} onClose={() => {}} />);
    await user().click(screen.getByRole('button', { name: /open inspection/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/say what the inspection is for/i);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('sends only what was filled in, trimmed', async () => {
    const onConfirm = vi.fn().mockResolvedValue(undefined);
    const onClose = vi.fn();
    render(<OpenInspectionDialog onConfirm={onConfirm} onClose={onClose} />);
    fill(screen.getByLabelText(/^What is it for/), '  Pre-pour inspection of the Level 3 slab  ');
    fill(screen.getByLabelText(/^Where/), 'Level 3');
    await user().selectOptions(screen.getByLabelText(/^Kind of inspection/), 'stage_inspection');
    await user().click(screen.getByRole('button', { name: /open inspection/i }));
    await vi.waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(onConfirm).toHaveBeenCalledWith({ visitType: 'stage_inspection', purpose: 'Pre-pour inspection of the Level 3 slab', locationText: 'Level 3' });
  });

  it('treats an emergency like any other inspection: an optional note, and nothing mandatory', async () => {
    const onConfirm = vi.fn().mockResolvedValue(undefined);
    render(<OpenInspectionDialog onConfirm={onConfirm} onClose={() => {}} />);
    expect(screen.queryByLabelText(/why the emergency/i)).toBeNull();
    await user().selectOptions(screen.getByLabelText(/^Kind of inspection/), 'emergency');
    expect(screen.getByLabelText(/why the emergency/i)).toBeInTheDocument();
    fill(screen.getByLabelText(/^What is it for/), 'The retaining wall has moved');
    await user().click(screen.getByRole('button', { name: /open inspection/i }));
    await vi.waitFor(() => expect(onConfirm).toHaveBeenCalled());
    expect(onConfirm).toHaveBeenCalledWith({ visitType: 'emergency', purpose: 'The retaining wall has moved' });
  });

  it('keeps the dialog open, with everything typed, when the server refuses', async () => {
    const onConfirm = vi.fn().mockRejectedValue(new Error('refused'));
    const onClose = vi.fn();
    render(<OpenInspectionDialog onConfirm={onConfirm} onClose={onClose} />);
    fill(screen.getByLabelText(/^What is it for/), 'Pre-pour inspection');
    await user().click(screen.getByRole('button', { name: /open inspection/i }));
    await vi.waitFor(() => expect(onConfirm).toHaveBeenCalled());
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByLabelText(/^What is it for/)).toHaveValue('Pre-pour inspection');
  });
});

describe('closing an inspection', () => {
  const members = [
    { id: 'm1', userId: 'u1', fullName: 'Amina Hassan', role: 'project_manager', organisationName: 'Plenge', status: 'active' },
    { id: 'm2', userId: 'u2', fullName: 'Wanjiru Kamau', role: 'consultant', organisationName: 'Plenge', status: 'active' },
    { id: 'm3', userId: 'u3', fullName: 'Left The Project', role: 'consultant', organisationName: 'Plenge', status: 'ended' },
  ] as ProjectMember[];

  it('says what closing does, and lists the people on the project, but not those who have left it', () => {
    render(<CloseInspectionDialog reference="SV-0004" members={members} onConfirm={vi.fn()} onClose={() => {}} />);
    expect(screen.getByText('Close SV-0004')).toBeInTheDocument();
    expect(screen.getByText(/closing locks the sim page/i)).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: /amina hassan/i })).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: /wanjiru kamau/i })).toBeInTheDocument();
    expect(screen.queryByRole('checkbox', { name: /left the project/i })).toBeNull();
  });

  it('needs at least one person recorded as present', async () => {
    const onConfirm = vi.fn();
    render(<CloseInspectionDialog reference="SV-0004" members={members} onConfirm={onConfirm} onClose={() => {}} />);
    await user().click(screen.getByRole('button', { name: /close inspection/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/record who was present/i);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('sends exactly who was ticked', async () => {
    const onConfirm = vi.fn().mockResolvedValue(undefined);
    const onClose = vi.fn();
    render(<CloseInspectionDialog reference="SV-0004" members={members} onConfirm={onConfirm} onClose={onClose} />);
    await user().click(screen.getByRole('checkbox', { name: /wanjiru kamau/i }));
    await user().click(screen.getByRole('checkbox', { name: /amina hassan/i }));
    await user().click(screen.getByRole('checkbox', { name: /amina hassan/i }));
    await user().click(screen.getByRole('button', { name: /close inspection/i }));
    await vi.waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(onConfirm).toHaveBeenCalledWith(['u2']);
  });

  it('keeps the dialog open, with the choices as they were, when the server refuses', async () => {
    const onConfirm = vi.fn().mockRejectedValue(new Error('refused'));
    const onClose = vi.fn();
    render(<CloseInspectionDialog reference="SV-0004" members={members} onConfirm={onConfirm} onClose={onClose} />);
    await user().click(screen.getByRole('checkbox', { name: /wanjiru kamau/i }));
    await user().click(screen.getByRole('button', { name: /close inspection/i }));
    await vi.waitFor(() => expect(onConfirm).toHaveBeenCalled());
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole('checkbox', { name: /wanjiru kamau/i })).toBeChecked();
  });
});
