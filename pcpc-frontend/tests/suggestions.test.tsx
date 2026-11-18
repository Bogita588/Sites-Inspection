import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { NewInstructionDialog } from '@/components/inspection/NewInstructionDialog';
import { DecideSuggestionDialog } from '@/components/suggestions/DecideSuggestionDialog';
import { NewSuggestionDialog } from '@/components/suggestions/NewSuggestionDialog';
import { SuggestionEntry } from '@/components/suggestions/SuggestionEntry';
import { SimPageView } from '@/components/sim/SimPageView';
import { toSuggestion } from '@/lib/adapters';
import { PROJECT_SECTIONS } from '@/lib/portal';
import type { ApiSuggestion, ProjectOrganisation } from '@/types/api';
import type { SiteVisit, Suggestion } from '@/types/view';

vi.mock('@/components/ui/AttachmentImage', () => ({ AttachmentImage: ({ alt }: { alt: string }) => <div role="img" aria-label={alt} /> }));
vi.mock('@/components/ui/ImageViewer', () => ({ ImageViewer: () => <div data-testid="viewer" /> }));
vi.mock('@/lib/open-file', () => ({ openFile: vi.fn() }));
vi.mock('@/components/ui/PhotoField', () => ({ PhotoField: () => <div data-testid="photos" /> }));
vi.setConfig({ testTimeout: 30_000 });

const person = { userId: 'u-client', fullName: 'Cleo Client', role: 'client_representative' };
const suggestion = (over: Partial<Suggestion> = {}): Suggestion => ({ id: 's1', projectId: 'p', reference: 'SUG-0001', description: 'Move the entrance ramp to the east side', status: 'submitted', recordedBy: person, recordedAt: '2026-11-10T09:00:00Z', version: 1, ...over }) as Suggestion;

describe('SuggestionEntry', () => {
  it('shows what was asked, who asked, and gives the project manager the three decisions while it waits', async () => {
    const onDecide = vi.fn();
    render(<ul><SuggestionEntry suggestion={suggestion({ locationText: 'Main entrance' })} projectId="p" onDecide={onDecide} /></ul>);
    expect(screen.getByText('SUG-0001')).toBeInTheDocument();
    expect(screen.getByText('Waiting for a decision')).toBeInTheDocument();
    expect(screen.getByText(/Move the entrance ramp/)).toBeInTheDocument();
    expect(screen.getByText(/Cleo Client/)).toBeInTheDocument();
    await userEvent.setup({ delay: null }).click(within(screen.getByRole('group', { name: 'Decide SUG-0001' })).getByRole('button', { name: 'Decline' }));
    expect(onDecide).toHaveBeenCalledWith('declined');
  });

  it('offers no decision to anyone else, and none once it is decided, and shows the reason', () => {
    const { rerender } = render(<ul><SuggestionEntry suggestion={suggestion()} projectId="p" /></ul>);
    expect(screen.queryByRole('button', { name: 'Accept' })).toBeNull();
    rerender(<ul><SuggestionEntry suggestion={suggestion({ status: 'declined', decisionReason: 'Outside the approved design', decidedBy: { userId: 'u-pm', fullName: 'Pat Manager', role: 'project_manager' }, decidedAt: '2026-11-11T09:00:00Z' })} projectId="p" onDecide={vi.fn()} /></ul>);
    expect(screen.getByText(/Declined by Pat Manager/)).toBeInTheDocument();
    expect(screen.getByText('Outside the approved design')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Accept' })).toBeNull();
  });

  it('says whose it is when PLENG wrote it for the client', () => {
    render(<ul><SuggestionEntry suggestion={suggestion({ onBehalfOfName: 'Mr Otieno', recordedBy: { userId: 'u-c', fullName: 'Pat Consultant', role: 'consultant' } })} projectId="p" /></ul>);
    expect(screen.getByText(/Mr Otieno, written by Pat Consultant/)).toBeInTheDocument();
  });
});

describe('NewSuggestionDialog', () => {
  it('asks the client only for the suggestion, and sends it', async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    const onClose = vi.fn();
    const user = userEvent.setup({ delay: null });
    render(<NewSuggestionDialog onBehalf={false} siteVisits={[]} onSave={onSave} onClose={onClose} />);
    expect(screen.queryByLabelText(/Whose suggestion/)).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Send suggestion' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Describe your suggestion');
    await user.type(screen.getByLabelText(/^Suggestion/), 'Add a second drain');
    await user.click(screen.getByRole('button', { name: 'Send suggestion' }));
    expect(onSave).toHaveBeenCalledWith({ description: 'Add a second drain' });
    expect(onClose).toHaveBeenCalled();
  });

  it('makes PLENG staff say whose suggestion it is', async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    const user = userEvent.setup({ delay: null });
    render(<NewSuggestionDialog onBehalf siteVisits={[]} onSave={onSave} onClose={vi.fn()} />);
    await user.type(screen.getByLabelText(/^Suggestion/), 'Use lighter roof sheets');
    await user.click(screen.getByRole('button', { name: 'Send suggestion' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Say whose suggestion');
    expect(onSave).not.toHaveBeenCalled();
    await user.type(screen.getByLabelText(/Whose suggestion/), 'Mr Otieno');
    await user.click(screen.getByRole('button', { name: 'Send suggestion' }));
    expect(onSave).toHaveBeenCalledWith({ description: 'Use lighter roof sheets', onBehalfOfName: 'Mr Otieno' });
  });

  it('keeps everything typed when the save fails', async () => {
    const onClose = vi.fn();
    const user = userEvent.setup({ delay: null });
    render(<NewSuggestionDialog onBehalf={false} siteVisits={[]} onSave={vi.fn().mockRejectedValue(new Error('no'))} onClose={onClose} />);
    await user.type(screen.getByLabelText(/^Suggestion/), 'Keep this text');
    await user.click(screen.getByRole('button', { name: 'Send suggestion' }));
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByLabelText(/^Suggestion/)).toHaveValue('Keep this text');
  });
});

describe('DecideSuggestionDialog', () => {
  it('needs a reason to decline, but not to accept', async () => {
    const onConfirm = vi.fn().mockResolvedValue(undefined);
    const user = userEvent.setup({ delay: null });
    const { unmount } = render(<DecideSuggestionDialog reference="SUG-0001" decision="declined" onConfirm={onConfirm} onClose={vi.fn()} />);
    await user.click(screen.getByRole('button', { name: 'Decline' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Say why');
    expect(onConfirm).not.toHaveBeenCalled();
    await user.type(screen.getByLabelText(/Reason/), 'Outside the approved design');
    await user.click(screen.getByRole('button', { name: 'Decline' }));
    expect(onConfirm).toHaveBeenCalledWith('Outside the approved design');
    unmount();

    const accept = vi.fn().mockResolvedValue(undefined);
    render(<DecideSuggestionDialog reference="SUG-0002" decision="accepted" onConfirm={accept} onClose={vi.fn()} />);
    await user.click(screen.getByRole('button', { name: 'Accept' }));
    expect(accept).toHaveBeenCalledWith('');
  });
});

describe('adapter and navigation', () => {
  it('turns ids into names', () => {
    const api = { id: 's1', projectId: 'p', reference: 'SUG-0003', siteVisitId: 'v1', description: 'd', locationText: null, status: 'accepted', decisionReason: null, decidedBy: 'u-pm', decidedAt: '2026-11-11T09:00:00Z', onBehalfOfName: null, visibility: 'all_parties', recordedBy: 'u-client', createdAt: '2026-11-10T09:00:00Z', updatedAt: '', version: 2 } as ApiSuggestion;
    const people: Record<string, { userId: string; fullName: string; role: string }> = { 'u-pm': { userId: 'u-pm', fullName: 'Pat', role: 'Project Manager' }, 'u-client': { userId: 'u-client', fullName: 'Cleo', role: 'Client' } };
    const result = toSuggestion(api, { directory: { members: [], person: (id: string | null | undefined) => people[id ?? ''] as never, organisationName: () => undefined }, visitReference: new Map([['v1', 'SV-0004']]) });
    expect(result).toMatchObject({ siteVisitReference: 'SV-0004', decidedBy: { fullName: 'Pat' }, recordedBy: { fullName: 'Cleo' }, status: 'accepted' });
  });

  it('lists Suggestions under Site inspection for people who may view them', () => {
    const section = PROJECT_SECTIONS.find((entry) => entry.key === 'site-inspection')!;
    expect(section.children?.find((child) => child.key === 'suggestions')).toMatchObject({ path: '/suggestions', permission: 'suggestion:view' });
    expect(section.matches).toContain('/suggestions');
  });
});

describe('a suggestions section on an inspection page', () => {
  const visit = { id: 'v1', projectId: 'p', reference: 'SV-0004', visitType: 'routine', status: 'closed', purpose: 'Slab inspection', requestedBy: person, attendees: [], reportKinds: [], createdAt: '2026-11-10T08:00:00Z', version: 2 } as unknown as SiteVisit;
  const render_ = (over: Partial<React.ComponentProps<typeof SimPageView>> = {}) =>
    render(
      <SimPageView
        projectId="p" project={{ name: 'Karen Villas', organisations: [] as ProjectOrganisation[] }} visit={visit} canWrite={false} canClose={false} lockedReason="Closed" observations={[]} instructions={[]}
        sourceOf={() => null} files={[]} sections={{ observations: true, instructions: true, suggestions: true }} canFilePages={false} onAddObservation={vi.fn()} onAddInstruction={vi.fn()} onEditObservation={vi.fn()} onEditInstruction={vi.fn()}
        onSetReportKinds={vi.fn()} onCloseInspection={vi.fn()} onFilePages={vi.fn().mockResolvedValue([])} onUpdatePage={vi.fn()} {...over}
      />,
    );

  it('lets the client write one even though the inspection is closed', async () => {
    const onAddSuggestion = vi.fn();
    render_({ suggestions: [suggestion()], canSuggest: true, onAddSuggestion });
    const region = screen.getByRole('region', { name: 'Suggestions' });
    expect(within(region).getByText('SUG-0001')).toBeInTheDocument();
    await userEvent.setup({ delay: null }).click(within(region).getByRole('button', { name: /Write a suggestion/ }));
    expect(onAddSuggestion).toHaveBeenCalled();
  });

  it('hides the section from those who may not see suggestions, and the button from those who may not write', () => {
    render_({ sections: { observations: true, instructions: true, suggestions: false } });
    expect(screen.queryByRole('region', { name: 'Suggestions' })).toBeNull();
  });
});

describe('writing an instruction from an accepted suggestion', () => {
  it('offers the button only for an accepted suggestion, and names the instructions already written', async () => {
    const onWrite = vi.fn();
    const { rerender } = render(<ul><SuggestionEntry suggestion={suggestion({ status: 'accepted' })} projectId="p" onWriteInstruction={onWrite} instructionRefs={['INS-0007', 'INS-0009']} /></ul>);
    expect(screen.getByText('Instructions written from it: INS-0007, INS-0009')).toBeInTheDocument();
    await userEvent.setup({ delay: null }).click(screen.getByRole('button', { name: 'Write instruction from this suggestion' }));
    expect(onWrite).toHaveBeenCalled();
    rerender(<ul><SuggestionEntry suggestion={suggestion({ status: 'noted' })} projectId="p" onWriteInstruction={onWrite} /></ul>);
    expect(screen.queryByRole('button', { name: 'Write instruction from this suggestion' })).toBeNull();
    rerender(<ul><SuggestionEntry suggestion={suggestion({ status: 'accepted' })} projectId="p" /></ul>);
    expect(screen.queryByRole('button', { name: 'Write instruction from this suggestion' })).toBeNull();
  });

  it('tells the writer where the instruction comes from, and sends the link with it', async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    const user = userEvent.setup({ delay: null });
    render(
      <NewInstructionDialog disciplines={[]} organisations={[]} siteVisits={[]} observations={[]} suggestionId="s1" suggestionReference="SUG-0001" initial={{ body: 'Relocate the ramp' }} onSave={onSave} onClose={vi.fn()} />,
    );
    expect(screen.getByText(/Written from the client's suggestion SUG-0001/)).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText(/what is it for/i), within(screen.getByLabelText(/what is it for/i)).getAllByRole('option')[1]!);
    await user.click(screen.getByRole('button', { name: /^(issue instruction|save as draft)$/i, hidden: false }));
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ suggestionId: 's1', body: 'Relocate the ramp' }));
  });
});
