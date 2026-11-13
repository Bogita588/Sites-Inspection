import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { SimPageView } from '@/components/sim/SimPageView';
import type { ApiAttachment } from '@/types/api';
import type { Observation, SiteInstruction, SiteVisit } from '@/types/view';

vi.mock('@/components/ui/AttachmentImage', () => ({
  AttachmentImage: ({ alt }: { alt: string }) => <div role="img" aria-label={alt} />,
}));
vi.setConfig({ testTimeout: 30_000 });

const visit = (over: Partial<SiteVisit> = {}): SiteVisit =>
  ({
    id: 'v1', projectId: 'p', reference: 'SV-0004', visitType: 'routine', status: 'open', purpose: 'Pre-pour inspection of the Level 3 slab', locationText: 'Level 3',
    requestedBy: { userId: 'u1', fullName: 'Clerk Wanjiru', role: 'clerk_of_works' }, attendees: [], createdAt: '2026-11-10T08:00:00Z', version: 2, ...over,
  }) as SiteVisit;

const observation = { id: 'o1', reference: 'OBS-0001', description: 'Honeycombing at column C4', visibility: 'all_parties', sourceKey: 'architecture', locationText: 'Column C4', recordedBy: { userId: 'u2', fullName: 'Consultant Otieno', role: 'consultant' }, recordedAt: '2026-11-10T09:00:00Z' } as unknown as Observation;
const instruction = { id: 'i1', reference: 'INS-0001', title: 'Repair column C4', body: 'Break out and repair', priority: 'high', status: 'issued', visibility: 'all_parties', instructionType: 'quality_testing', affectsBoq: true, createdBy: { userId: 'u2', fullName: 'Consultant Otieno', role: 'consultant' } } as unknown as SiteInstruction;
const file = (over: Partial<ApiAttachment>): ApiAttachment => ({ id: 'f', originalFilename: 'photo.jpg', mimeType: 'image/jpeg', sizeBytes: 2048, kind: 'evidence', simPageNumber: null, ...over }) as ApiAttachment;
const SOURCES: Record<string, string> = { architecture: 'Architecture', clerk_of_works: 'Clerk of works', contractor_representative: 'Contractor' };

function setup(over: Partial<React.ComponentProps<typeof SimPageView>> = {}) {
  const onAdd = vi.fn();
  const onAddFiles = vi.fn().mockResolvedValue(undefined);
  const onCloseInspection = vi.fn();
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
      onAdd={onAdd}
      onCloseInspection={onCloseInspection}
      onAddFiles={onAddFiles}
      {...over}
    />,
  );
  return { onAdd, onAddFiles, onCloseInspection, user: userEvent.setup({ delay: null }) };
}

describe('an inspection\'s SIM page', () => {
  it('shows what the inspection is, who opened it, and that it is open', () => {
    setup();
    expect(screen.getByRole('heading', { name: /pre-pour inspection of the level 3 slab/i })).toBeInTheDocument();
    expect(screen.getByText('SV-0004')).toBeInTheDocument();
    expect(screen.getByText('Open')).toBeInTheDocument();
    expect(screen.getByText(/opened by clerk wanjiru/i)).toBeInTheDocument();
  });

  it('gives someone who may write one button to add to the page, and says what can be added', async () => {
    const { onAdd, user } = setup();
    expect(screen.getByText(/you can add observations and instructions/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /add to this page/i }));
    expect(onAdd).toHaveBeenCalledTimes(1);
  });

  it('lets the project manager close an open inspection, and nobody else', async () => {
    const manager = setup({ canClose: true });
    await manager.user.click(screen.getByRole('button', { name: /close inspection/i }));
    expect(manager.onCloseInspection).toHaveBeenCalledTimes(1);
  });

  it('offers nobody else a way to close it', () => {
    setup({ canClose: false });
    expect(screen.queryByRole('button', { name: /close inspection/i })).toBeNull();
  });

  it('shows someone who may only read why, and offers no way to write or attach', () => {
    setup({ canWrite: false, lockedReason: 'Your role can read this SIM page but not write on it.' });
    expect(screen.getByRole('status')).toHaveTextContent(/can read this sim page but not write/i);
    expect(screen.queryByRole('button', { name: /add to this page/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /add files/i })).toBeNull();
  });

  it('shows a closed inspection as locked, who was present, and no way to close it again', () => {
    setup({
      visit: visit({ status: 'closed', completedAt: '2026-11-11T10:00:00Z', attendees: [{ userId: 'u2', fullName: 'Consultant Otieno', role: 'consultant', organisationRole: 'consultant', organisationName: 'Plenge', attendance: 'attended' }] }),
      canWrite: false,
      canClose: false,
      lockedReason: 'This inspection is closed, so its SIM page is locked.',
    });
    expect(screen.getByText('Closed', { selector: 'span' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(/locked/i);
    expect(screen.getByText(/present at this inspection/i)).toBeInTheDocument();
    expect(screen.getByText(/consultant otieno \(attended\)/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /close inspection/i })).toBeNull();
  });

  it('lists observations and instructions, and has no section for defects', () => {
    setup();
    expect(within(screen.getByRole('region', { name: /observations/i })).getByText('OBS-0001')).toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: /instructions/i })).getByText('Repair column C4')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: /defects/i })).toBeNull();
  });

  it('shows where each observation came from: the author\'s discipline, or their role', () => {
    setup({ observations: [observation, { ...observation, id: 'o2', reference: 'OBS-0002', sourceKey: 'clerk_of_works' } as Observation, { ...observation, id: 'o3', reference: 'OBS-0003', sourceKey: 'contractor_representative' } as Observation] });
    const section = within(screen.getByRole('region', { name: /observations/i }));
    expect(section.getByText('From: Architecture')).toBeInTheDocument();
    expect(section.getByText('From: Clerk of works')).toBeInTheDocument();
    expect(section.getByText('From: Contractor')).toBeInTheDocument();
  });

  it('shows no source label for an old note that has none', () => {
    setup({ observations: [{ ...observation, sourceKey: undefined } as Observation] });
    expect(screen.queryByText(/^From:/)).toBeNull();
  });

  it('shows an instruction\'s audience, its priority and the BOQ marker, but a plain note only its audience', () => {
    setup();
    const note = within(screen.getByRole('region', { name: /observations/i }));
    expect(note.getByText('All parties')).toBeInTheDocument();
    expect(note.queryByText('Affects BOQ')).toBeNull();
    const order = within(screen.getByRole('region', { name: /instructions/i }));
    expect(order.getByText('Affects BOQ')).toBeInTheDocument();
    expect(order.getByText('Quality control and material testing')).toBeInTheDocument();
  });

  it('says so when a section is empty, and hides a section the role may not see at all', () => {
    setup({ observations: [], sections: { observations: true, instructions: false } });
    expect(within(screen.getByRole('region', { name: /observations/i })).getByText(/no observations on this page that you can see/i)).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: /instructions/i })).toBeNull();
  });

  it('shows the photos of the paper SIM first, in page order, and opens other files on request', () => {
    setup({ files: [file({ id: 'a', originalFilename: 'overview.jpg' }), file({ id: 'b', kind: 'sim_page', simPageNumber: 7 }), file({ id: 'c', kind: 'sim_page', simPageNumber: 2 }), file({ id: 'd', mimeType: 'application/pdf', originalFilename: 'minutes.pdf' })] });
    const files = within(screen.getByRole('region', { name: /files/i })).getAllByRole('listitem');
    expect(files.map((item) => item.textContent)).toEqual([expect.stringContaining('SIM page 2'), expect.stringContaining('SIM page 7'), expect.stringContaining('overview.jpg'), expect.stringContaining('minutes.pdf')]);
    expect(within(files[3]!).getByRole('button', { name: /open/i })).toBeInTheDocument();
  });

  it('lets a writer attach a photo of the paper page, with its number', async () => {
    const { onAddFiles, user } = setup();
    const photo = new File(['x'], 'page-3.jpg', { type: 'image/jpeg' });
    await user.upload(screen.getByTestId('evidence-files'), photo);
    await user.click(screen.getByRole('checkbox', { name: /photo of the paper sim page/i }));
    await user.type(screen.getByLabelText(/page number/i), '3');
    await user.click(screen.getByRole('button', { name: /attach 1 file/i }));
    expect(onAddFiles).toHaveBeenCalledWith([photo], { simPage: true, pageNumber: 3 });
  });

  it('shows each entry\'s own photos under it, and lets a video or PDF be opened', () => {
    setup({ entryFiles: { o1: [file({ id: 'photo-1', originalFilename: 'wide-shot.jpg' }), file({ id: 'clip-1', mimeType: 'video/mp4', originalFilename: 'clip.mp4' })] } });
    const card = screen.getByText('OBS-0001').closest('li')!;
    expect(within(card).getByRole('img', { name: 'wide-shot.jpg' })).toBeInTheDocument();
    expect(within(card).getByRole('button', { name: /video/i })).toBeInTheDocument();
    expect(within(screen.getByText('INS-0001').closest('li')!).queryByRole('img')).toBeNull();
  });
});
