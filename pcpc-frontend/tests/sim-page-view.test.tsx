import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { SimPageView } from '@/components/sim/SimPageView';
import type { ApiAttachment } from '@/types/api';
import type { Observation, SiteInstruction, SiteVisit } from '@/types/view';

vi.mock('@/components/ui/AttachmentImage', () => ({ AttachmentImage: ({ alt }: { alt: string }) => <div role="img" aria-label={alt} /> }));
vi.mock('@/components/ui/ImageViewer', () => ({ ImageViewer: () => <div data-testid="viewer" /> }));
vi.mock('@/lib/open-file', () => ({ openFile: vi.fn() }));
vi.setConfig({ testTimeout: 30_000 });

const visit = (over: Partial<SiteVisit> = {}): SiteVisit =>
  ({
    id: 'v1', projectId: 'p', reference: 'SV-0004', visitType: 'routine', status: 'open', purpose: 'Pre-pour inspection of the Level 3 slab', locationText: 'Level 3', constructionStage: 'Superstructure',
    requestedBy: { userId: 'u1', fullName: 'Clerk Wanjiru', role: 'clerk_of_works' }, attendees: [], createdAt: '2026-11-10T08:00:00Z', version: 2, ...over,
  }) as SiteVisit;

const person = { userId: 'u2', fullName: 'Consultant Otieno', role: 'consultant' };
const observation = { id: 'o1', reference: 'OBS-0001', description: 'Honeycombing at column C4', visibility: 'all_parties', sourceKey: 'architecture', locationText: 'Column C4', recordedBy: person, recordedAt: '2026-11-10T09:00:00Z' } as unknown as Observation;
const instruction = { id: 'i1', reference: 'INS-0001', title: 'Repair column C4', body: 'Break out and repair', status: 'issued', visibility: 'all_parties', instructionType: 'quality_testing', affectsBoq: true, createdBy: person } as unknown as SiteInstruction;
const file = (over: Partial<ApiAttachment>): ApiAttachment => ({ id: 'f', originalFilename: 'photo.jpg', mimeType: 'image/jpeg', sizeBytes: 2048, kind: 'evidence', simPageNumber: null, createdAt: '2026-11-10T10:00:00Z', ...over }) as ApiAttachment;
const SOURCES: Record<string, string> = { architecture: 'Architecture', clerk_of_works: 'Clerk of works', contractor_representative: 'Contractor' };

function setup(over: Partial<React.ComponentProps<typeof SimPageView>> = {}) {
  const onAdd = vi.fn();
  const onCloseInspection = vi.fn();
  const onFilePages = vi.fn().mockResolvedValue([]);
  const onUpdatePage = vi.fn().mockResolvedValue(undefined);
  render(
    <SimPageView
      projectId="p"
      visit={visit()}
      canWrite
      canClose={false}
      lockedReason={null}
      observations={[observation]}
      instructions={[instruction]}
      sourceOf={(key) => (key ? (SOURCES[key] ?? null) : null)}
      files={[]}
      sections={{ observations: true, instructions: true }}
      canFilePages
      onAdd={onAdd}
      onCloseInspection={onCloseInspection}
      onFilePages={onFilePages}
      onUpdatePage={onUpdatePage}
      {...over}
    />,
  );
  return { onAdd, onCloseInspection, onFilePages, onUpdatePage, user: userEvent.setup({ delay: null }) };
}

describe('an inspection\'s page in the Site Instruction Manual: the top', () => {
  it('shows what the inspection is: its reference, state, kind, purpose, place, stage and who opened it', () => {
    setup();
    expect(screen.getByRole('heading', { level: 1, name: /pre-pour inspection of the level 3 slab/i })).toBeInTheDocument();
    expect(screen.getByText('SV-0004')).toBeInTheDocument();
    expect(screen.getByText('Open')).toBeInTheDocument();
    expect(screen.getByText('Routine inspection')).toBeInTheDocument();
    expect(screen.getByText(/level 3 · superstructure/i)).toBeInTheDocument();
    expect(screen.getByText(/opened by clerk wanjiru/i)).toBeInTheDocument();
  });

  it('goes back to the list, which is called the Site Instruction Manual', () => {
    setup();
    const back = screen.getByRole('link', { name: /site instruction manual/i });
    expect(back).toHaveAttribute('href', '/projects/p/sim');
  });

  it('gives someone who may write one button to add to the page, and says what can be done', async () => {
    const { onAdd, user } = setup();
    expect(screen.getByText(/you can add observations and instructions, and file the pages of the paper manual/i)).toBeInTheDocument();
    await user.click(screen.getAllByRole('button', { name: /add to this page/i })[0]!);
    expect(onAdd).toHaveBeenCalledTimes(1);
  });

  it('keeps the two actions people use on site in a bar within reach on a phone', async () => {
    const { onAdd, user } = setup();
    await user.click(screen.getByRole('button', { name: /^add entry$/i }));
    expect(onAdd).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('link', { name: /paper page/i })).toHaveAttribute('href', '#paper-manual');
  });

  it('links to the paper manual at the bottom of the page for those who file it', () => {
    setup();
    expect(screen.getByRole('link', { name: /^paper manual$/i })).toHaveAttribute('href', '#paper-manual');
  });

  it('lets the project manager close an open inspection, and nobody else', async () => {
    const manager = setup({ canClose: true });
    await manager.user.click(screen.getAllByRole('button', { name: /close inspection/i })[0]!);
    expect(manager.onCloseInspection).toHaveBeenCalledTimes(1);
  });

  it('offers nobody else a way to close it', () => {
    setup({ canClose: false });
    expect(screen.queryByRole('button', { name: /close inspection/i })).toBeNull();
  });

  it('tells someone who may only read why, and offers no way to write or file', () => {
    setup({ canWrite: false, canFilePages: false, lockedReason: 'Your role can read this Site Instruction Manual page but not write on it.' });
    expect(screen.getByRole('status')).toHaveTextContent(/can read this site instruction manual page but not write/i);
    expect(screen.queryByRole('button', { name: /add to this page|add entry/i })).toBeNull();
    expect(screen.queryByRole('link', { name: /paper page|^paper manual$/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /take photo|upload pages/i })).toBeNull();
  });

  it('shows a closed inspection as locked, with who was present, and no way to close it again', () => {
    setup({
      visit: visit({ status: 'closed', completedAt: '2026-11-11T10:00:00Z', attendees: [{ userId: 'u2', fullName: 'Consultant Otieno', role: 'consultant', organisationRole: 'consultant', organisationName: 'Plenge', attendance: 'attended' }] }),
      canWrite: false,
      canFilePages: false,
      lockedReason: 'This inspection is closed, so its Site Instruction Manual page is locked.',
    });
    expect(screen.getByText('Closed', { selector: 'span' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(/locked/i);
    expect(screen.getByText(/present at this inspection/i)).toBeInTheDocument();
    expect(screen.getByText(/consultant otieno \(attended\)/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /close inspection/i })).toBeNull();
  });

  it('shows an emergency\'s reason', () => {
    setup({ visit: visit({ visitType: 'emergency', emergencyReason: 'The retaining wall has moved' }) });
    expect(screen.getByText(/why it could not wait/i)).toBeInTheDocument();
    expect(screen.getByText('The retaining wall has moved')).toBeInTheDocument();
  });
});

describe('the summary under the top', () => {
  const tile = (name: RegExp) => within(screen.getByRole('group', { name: 'Summary' })).getByText(name).parentElement!;

  it('counts the observations, the instructions, the paper pages and who was present', () => {
    setup({ files: [file({ id: 'a', kind: 'sim_page', simPageNumber: 1 }), file({ id: 'b', kind: 'sim_page', simPageNumber: 2 }), file({ id: 'c' })] });
    expect(tile(/^observations$/i)).toHaveTextContent('1');
    expect(tile(/^instructions$/i)).toHaveTextContent('1');
    expect(tile(/^paper pages$/i)).toHaveTextContent('2');
    expect(tile(/^present$/i)).toHaveTextContent('0');
  });

  it('says that who was present is recorded when the inspection closes', () => {
    setup();
    expect(within(screen.getByRole('group', { name: 'Summary' })).getByText(/recorded at closing/i)).toBeInTheDocument();
  });

  it('leaves out the tile for a section the role may not see', () => {
    setup({ sections: { observations: true, instructions: false } });
    expect(within(screen.getByRole('group', { name: 'Summary' })).queryByText(/^instructions$/i)).toBeNull();
  });
});

describe('the entries', () => {
  it('lists observations and instructions, each in its own region', () => {
    setup();
    expect(within(screen.getByRole('region', { name: 'Observations' })).getByText('OBS-0001')).toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: 'Instructions' })).getByText('Repair column C4')).toBeInTheDocument();
  });

  it('can be filtered to observations or instructions, with the counts shown', async () => {
    const { user } = setup();
    expect(screen.getByRole('button', { name: 'All (2)' })).toHaveAttribute('aria-pressed', 'true');
    await user.click(screen.getByRole('button', { name: 'Observations (1)' }));
    expect(screen.getByRole('region', { name: 'Observations' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Instructions' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Instructions (1)' }));
    expect(screen.queryByRole('region', { name: 'Observations' })).toBeNull();
    expect(screen.getByRole('region', { name: 'Instructions' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'All (2)' }));
    expect(screen.getByRole('region', { name: 'Observations' })).toBeInTheDocument();
  });

  it('offers no filter when the role may see only one kind', () => {
    setup({ sections: { observations: true, instructions: false } });
    expect(screen.queryByRole('group', { name: /show entries/i })).toBeNull();
    expect(screen.queryByRole('region', { name: 'Instructions' })).toBeNull();
  });

  it('shows where each observation came from, and an instruction\'s type and BOQ marker', () => {
    setup();
    expect(within(screen.getByRole('region', { name: 'Observations' })).getByText('From: Architecture')).toBeInTheDocument();
    const order = within(screen.getByRole('region', { name: 'Instructions' }));
    expect(order.getByText('Quality control and material testing')).toBeInTheDocument();
    expect(order.getByText('Affects BOQ')).toBeInTheDocument();
  });

  it('says so when a kind has nothing on this page', () => {
    setup({ observations: [], instructions: [] });
    expect(within(screen.getByRole('region', { name: 'Observations' })).getByText(/no observations on this page that you can see/i)).toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: 'Instructions' })).getByText(/no instructions on this page that you can see/i)).toBeInTheDocument();
  });

  it('shows each entry\'s own photos under it', () => {
    setup({ entryFiles: { o1: [file({ id: 'photo-1', originalFilename: 'wide-shot.jpg' })] } });
    const card = screen.getByText('OBS-0001').closest('li')!;
    expect(within(card).getByRole('button', { name: /open photo wide-shot\.jpg/i })).toBeInTheDocument();
    expect(within(screen.getByText('INS-0001').closest('li')!).queryByRole('button', { name: /open photo/i })).toBeNull();
  });
});

describe('the paper manual is at the bottom', () => {
  it('comes after the entries', () => {
    setup();
    const entries = screen.getByRole('region', { name: 'Instructions' });
    const manual = screen.getByRole('region', { name: 'Paper manual' });
    expect(entries.compareDocumentPosition(manual) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('holds the pages filed for this inspection, in page order', () => {
    setup({ files: [file({ id: 'b', kind: 'sim_page', simPageNumber: 7 }), file({ id: 'a', kind: 'sim_page', simPageNumber: 2 }), file({ id: 'x', originalFilename: 'delivery.jpg' })] });
    const pages = within(screen.getByRole('list', { name: /pages of the paper manual/i })).getAllByRole('listitem');
    expect(pages.map((item) => within(item).getByText(/^Page \d/).textContent)).toEqual(['Page 2', 'Page 7']);
    expect(screen.getByText(/other files on this inspection/i)).toBeInTheDocument();
  });

  it('passes the filing of pages and the correction of a page on', async () => {
    const { onFilePages, onUpdatePage } = setup({ files: [file({ id: 'a', kind: 'sim_page', simPageNumber: 1 })] });
    expect(onFilePages).not.toHaveBeenCalled();
    expect(onUpdatePage).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: /edit details of page 1/i })).toBeInTheDocument();
  });
});
