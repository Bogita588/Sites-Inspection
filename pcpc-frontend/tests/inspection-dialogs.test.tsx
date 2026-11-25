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
  it('offers the six kinds of inspection and Other, with nothing about requests, and defaults to routine', () => {
    render(<OpenInspectionDialog onConfirm={vi.fn()} onClose={() => {}} />);
    const kinds = within(screen.getByLabelText(/^Kind of inspection/)).getAllByRole('option').map((option) => option.getAttribute('value'));
    // The six kinds, then "Other" for a kind of the person's own.
    expect(kinds).toEqual(['', 'routine', 'random', 'stage_inspection', 'emergency', 'follow_up', 'final_inspection', '__other__']);
    expect(screen.getByLabelText(/^Kind of inspection/)).toHaveDisplayValue('Routine inspection');
    expect(OFFERED_VISIT_TYPES.map((type) => VISIT_TYPE_LABEL[type])).toEqual(['Routine inspection', 'Random / unannounced', 'Stage inspection', 'Emergency inspection', 'Follow-up inspection', 'Final inspection']);
    expect(screen.getByText(/start now, on site/i)).toBeInTheDocument();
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

describe('opening an inspection from the first page', () => {
  const projects = [{ id: 'p1', label: 'Karen Villas (PRJ-0001)' }, { id: 'p2', label: 'Westlands Tower (PRJ-0002)' }];

  it('asks which project, and offers only the ones it was given', () => {
    render(<OpenInspectionDialog projects={projects} onConfirm={vi.fn()} onClose={() => {}} />);
    const options = within(screen.getByLabelText(/^Which project/)).getAllByRole('option').map((option) => option.textContent);
    expect(options).toEqual(['Choose a project', 'Karen Villas (PRJ-0001)', 'Westlands Tower (PRJ-0002)']);
  });

  it('will not open anything until a project is chosen', async () => {
    const onConfirm = vi.fn();
    render(<OpenInspectionDialog projects={projects} onConfirm={onConfirm} onClose={() => {}} />);
    fill(screen.getByLabelText(/^What is it for/), 'Pre-pour inspection');
    await user().click(screen.getByRole('button', { name: /open inspection/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/choose the project/i);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('sends the chosen project with the inspection', async () => {
    const onConfirm = vi.fn().mockResolvedValue(undefined);
    const onClose = vi.fn();
    render(<OpenInspectionDialog projects={projects} onConfirm={onConfirm} onClose={onClose} />);
    await user().selectOptions(screen.getByLabelText(/^Which project/), 'p2');
    fill(screen.getByLabelText(/^What is it for/), 'Pre-pour inspection');
    await user().click(screen.getByRole('button', { name: /open inspection/i }));
    await vi.waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(onConfirm).toHaveBeenCalledWith({ projectId: 'p2', visitType: 'routine', purpose: 'Pre-pour inspection' });
  });

  it('chooses the project for a person who has only one', async () => {
    const onConfirm = vi.fn().mockResolvedValue(undefined);
    render(<OpenInspectionDialog projects={[projects[0]!]} onConfirm={onConfirm} onClose={() => {}} />);
    expect(screen.getByLabelText(/^Which project/)).toHaveValue('p1');
    fill(screen.getByLabelText(/^What is it for/), 'Walk-round');
    await user().click(screen.getByRole('button', { name: /open inspection/i }));
    await vi.waitFor(() => expect(onConfirm).toHaveBeenCalled());
    expect(onConfirm).toHaveBeenCalledWith(expect.objectContaining({ projectId: 'p1' }));
  });

  it('does not ask for a project inside a project, and sends none', async () => {
    const onConfirm = vi.fn().mockResolvedValue(undefined);
    render(<OpenInspectionDialog onConfirm={onConfirm} onClose={() => {}} />);
    expect(screen.queryByLabelText(/^Which project/)).toBeNull();
    fill(screen.getByLabelText(/^What is it for/), 'Walk-round');
    await user().click(screen.getByRole('button', { name: /open inspection/i }));
    await vi.waitFor(() => expect(onConfirm).toHaveBeenCalled());
    expect(onConfirm.mock.calls[0]![0]).not.toHaveProperty('projectId');
  });
});

describe('the checklist when an inspection is opened', () => {
  it('offers site report, site instructions and site incident, all optional and none ticked', () => {
    render(<OpenInspectionDialog onConfirm={vi.fn()} onClose={() => {}} />);
    for (const name of ['Site report', 'Site instructions', 'Site incident']) expect(screen.getByRole('checkbox', { name })).not.toBeChecked();
  });

  it('sends what was ticked, in any combination, and nothing when nothing was', async () => {
    const onConfirm = vi.fn().mockResolvedValue(undefined);
    render(<OpenInspectionDialog onConfirm={onConfirm} onClose={() => {}} />);
    fill(screen.getByLabelText(/^What is it for/), 'Pre-pour inspection');
    await user().click(screen.getByRole('button', { name: /open inspection/i }));
    await vi.waitFor(() => expect(onConfirm).toHaveBeenCalled());
    expect(onConfirm.mock.calls[0]![0]).not.toHaveProperty('reportKinds');
    document.body.innerHTML = '';
    const again = vi.fn().mockResolvedValue(undefined);
    render(<OpenInspectionDialog onConfirm={again} onClose={() => {}} />);
    fill(screen.getByLabelText(/^What is it for/), 'Pre-pour inspection');
    await user().click(screen.getByRole('checkbox', { name: 'Site report' }));
    await user().click(screen.getByRole('checkbox', { name: 'Site incident' }));
    await user().click(screen.getByRole('button', { name: /open inspection/i }));
    await vi.waitFor(() => expect(again).toHaveBeenCalled());
    expect(again.mock.calls[0]![0]).toMatchObject({ reportKinds: ['site_report', 'site_incident'] });
  });

  it('says who writes on the new sheet: the consultants and the clerk of works', () => {
    render(<OpenInspectionDialog onConfirm={vi.fn()} onClose={() => {}} />);
    expect(screen.getByText(/the consultants and the clerk of works write on the page/i)).toBeInTheDocument();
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
    expect(screen.getByText(/closing locks its site instruction manual page/i)).toBeInTheDocument();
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
    expect(onConfirm).toHaveBeenCalledWith({ attendedUserIds: ['u2'], issueInstructionIds: [], discardInstructionIds: [] });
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

describe('closing an inspection with instructions written on it', () => {
  const members = [
    { id: 'm1', userId: 'u1', fullName: 'Amina Hassan', role: 'project_manager', organisationName: 'PLENG', organisationRole: 'consultant', status: 'active' },
    { id: 'm2', userId: 'u9', fullName: 'Peter Otieno', role: 'contractor_representative', organisationName: 'BuildCo', organisationRole: 'contractor', status: 'active' },
  ] as ProjectMember[];
  const drafts = [
    { id: 'd1', reference: 'INS-0001', title: 'Rebar cover' },
    { id: 'd2', reference: 'INS-0002', title: 'Formwork props' },
  ];

  it('lists every draft, issued by default, and says how many will be issued', () => {
    render(<CloseInspectionDialog reference="SV-0004" members={members} drafts={drafts} onConfirm={vi.fn()} onClose={() => {}} />);
    expect(screen.getByRole('checkbox', { name: /INS-0001/ })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: /INS-0002/ })).toBeChecked();
    expect(screen.getByRole('button', { name: /issue 2 and close inspection/i })).toBeInTheDocument();
  });

  it('keeps a disputed instruction out: it is discarded, not issued', async () => {
    const onConfirm = vi.fn().mockResolvedValue(undefined);
    render(<CloseInspectionDialog reference="SV-0004" members={members} drafts={drafts} onConfirm={onConfirm} onClose={() => {}} />);
    await user().click(screen.getByRole('checkbox', { name: /amina hassan/i }));
    await user().click(screen.getByRole('checkbox', { name: /INS-0002/ }));
    await user().click(screen.getByRole('button', { name: /issue 1 and close inspection/i }));
    await vi.waitFor(() => expect(onConfirm).toHaveBeenCalled());
    expect(onConfirm).toHaveBeenCalledWith({ attendedUserIds: ['u1'], issueInstructionIds: ['d1'], discardInstructionIds: ['d2'] });
  });

  it('records the contractor acknowledging the whole set, as the one contractor representative', async () => {
    const onConfirm = vi.fn().mockResolvedValue(undefined);
    render(<CloseInspectionDialog reference="SV-0004" members={members} drafts={drafts} onConfirm={onConfirm} onClose={() => {}} />);
    await user().click(screen.getByRole('checkbox', { name: /amina hassan/i }));
    await user().click(screen.getByRole('checkbox', { name: /acknowledged all 2/i }));
    expect(screen.getByLabelText(/contractor representative/i)).toHaveDisplayValue('Peter Otieno');
    await user().click(screen.getByRole('button', { name: /issue 2 and close inspection/i }));
    await vi.waitFor(() => expect(onConfirm).toHaveBeenCalled());
    const sent = onConfirm.mock.calls[0]![0] as { acknowledgement: { contactUserId: string; method: string } };
    expect(sent.acknowledgement).toMatchObject({ contactUserId: 'u9', method: 'in_person' });
  });

  it('offers no acknowledgement when nothing is being issued', async () => {
    render(<CloseInspectionDialog reference="SV-0004" members={members} drafts={[]} onConfirm={vi.fn()} onClose={() => {}} />);
    expect(screen.queryByText(/did the contractor acknowledge/i)).toBeNull();
  });

  it('starts now by default, and asks for a date only when it is scheduled for later', async () => {
    const onConfirm = vi.fn().mockResolvedValue(undefined);
    render(<OpenInspectionDialog onConfirm={onConfirm} onClose={() => {}} />);
    expect(screen.queryByLabelText(/date and time/i)).toBeNull();
    await userEvent.type(screen.getByLabelText(/what is it for/i), 'Pour check');
    await userEvent.click(screen.getByLabelText(/schedule for later/i));
    await userEvent.click(screen.getByRole('button', { name: 'Schedule inspection' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Choose the date and time');
    expect(onConfirm).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText(/date and time/i), { target: { value: '2026-12-02T08:00' } });
    await userEvent.click(screen.getByRole('button', { name: 'Schedule inspection' }));
    expect(onConfirm).toHaveBeenCalledWith(expect.objectContaining({ startNow: false, scheduledAt: new Date('2026-12-02T08:00').toISOString() }));
  });
});
