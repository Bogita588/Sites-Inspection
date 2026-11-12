import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { SimPageView } from '@/components/sim/SimPageView';
import type { ApiAttachment } from '@/types/api';
import type { Defect, Observation, SiteInstruction, SiteVisit } from '@/types/view';

vi.mock('@/components/ui/AttachmentImage', () => ({
  AttachmentImage: ({ alt }: { alt: string }) => <div role="img" aria-label={alt} />,
}));

const visit = (over: Partial<SiteVisit> = {}): SiteVisit =>
  ({
    id: 'v1',
    projectId: 'p',
    reference: 'SV-0004',
    visitType: 'routine',
    status: 'approved',
    purpose: 'Pre-pour inspection of the Level 3 slab',
    locationText: 'Level 3',
    requestedBy: { userId: 'u1', fullName: 'Clerk Wanjiru', role: 'clerk_of_works' },
    attendees: [
      { userId: 'u2', fullName: 'Consultant Otieno', role: 'consultant', organisationRole: 'consultant', organisationName: 'Plenge', attendance: 'invited' },
    ],
    createdAt: '2026-11-10T08:00:00Z',
    version: 2,
    ...over,
  }) as SiteVisit;

const observation = { id: 'o1', reference: 'OBS-0001', description: 'Honeycombing at column C4', visibility: 'all_parties', category: 'quality', affectsBoq: true, locationText: 'Column C4', recordedBy: { userId: 'u2', fullName: 'Consultant Otieno', role: 'consultant' }, recordedAt: '2026-11-10T09:00:00Z' } as unknown as Observation;
const defect = { id: 'd1', reference: 'DEF-0001', title: 'Honeycombing on C4', description: 'Voids at the base', severity: 'high', status: 'open', visibility: 'contractor', identifiedBy: { userId: 'u2', fullName: 'Consultant Otieno' } } as unknown as Defect;
const instruction = { id: 'i1', reference: 'INS-0001', title: 'Repair column C4', body: 'Break out and repair', priority: 'high', status: 'issued', visibility: 'contractor', createdBy: { userId: 'u2', fullName: 'Consultant Otieno', role: 'consultant' } } as unknown as SiteInstruction;
const file = (over: Partial<ApiAttachment>): ApiAttachment => ({ id: 'f', originalFilename: 'photo.jpg', mimeType: 'image/jpeg', sizeBytes: 2048, kind: 'evidence', simPageNumber: null, ...over }) as ApiAttachment;

function setup(over: Partial<React.ComponentProps<typeof SimPageView>> = {}) {
  const onAdd = vi.fn();
  const onAddFiles = vi.fn().mockResolvedValue(undefined);
  render(
    <SimPageView
      projectId="p"
      visit={visit()}
      canWrite
      lockedReason={null}
      observations={[observation]}
      defects={[defect]}
      instructions={[instruction]}
      files={[]}
      sections={{ observations: true, defects: true, instructions: true }}
      onAdd={onAdd}
      onAddFiles={onAddFiles}
      {...over}
    />,
  );
  return { onAdd, onAddFiles, user: userEvent.setup() };
}

describe('a visit\'s SIM page', () => {
  it('shows what the visit is, and who was chosen for it', () => {
    setup();
    expect(screen.getByRole('heading', { name: /pre-pour inspection of the level 3 slab/i })).toBeInTheDocument();
    expect(screen.getByText('SV-0004')).toBeInTheDocument();
    expect(screen.getByText('Open')).toBeInTheDocument();
    expect(screen.getByText(/consultant otieno \(invited\)/i)).toBeInTheDocument();
  });

  it('gives someone who may write one button to add to the page', async () => {
    const { onAdd, user } = setup();
    await user.click(screen.getByRole('button', { name: /add to this page/i }));
    expect(onAdd).toHaveBeenCalledTimes(1);
    expect(screen.getByText(/this page is open/i)).toBeInTheDocument();
  });

  it('shows someone who may only read why, and offers no way to write or attach', () => {
    setup({ canWrite: false, lockedReason: 'Only the people chosen for this visit, and the project manager, can write on its SIM page.' });
    expect(screen.getByRole('status')).toHaveTextContent(/only the people chosen for this visit/i);
    expect(screen.queryByRole('button', { name: /add to this page/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /add files/i })).toBeNull();
  });

  it('tells everyone a locked page is locked', () => {
    setup({ visit: visit({ status: 'completed', completedAt: '2026-11-11T10:00:00Z' }), canWrite: false, lockedReason: 'This visit is completed, so its SIM page is locked.' });
    expect(screen.getByText('Completed', { selector: 'span' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(/locked/i);
  });

  it('lists the entries by section, each with its audience and a BOQ marker where it applies', () => {
    setup();
    const observations = screen.getByRole('region', { name: /observations/i });
    expect(within(observations).getByText('OBS-0001')).toBeInTheDocument();
    expect(within(observations).getByText('All parties')).toBeInTheDocument();
    expect(within(observations).getByText('Affects BOQ')).toBeInTheDocument();
    expect(within(observations).getByText('Quality')).toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: /defects/i })).getByText('Honeycombing on C4')).toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: /instructions/i })).getByText('Contractor')).toBeInTheDocument();
  });

  it('says so when a section is empty, and hides a section the role may not see at all', () => {
    setup({ observations: [], defects: [], sections: { observations: true, defects: false, instructions: true } });
    expect(within(screen.getByRole('region', { name: /observations/i })).getByText(/no observations on this page that you can see/i)).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: /defects/i })).toBeNull();
  });

  it('shows an emergency visit\'s reason prominently', () => {
    setup({ visit: visit({ visitType: 'emergency', emergencyReason: 'The retaining wall has moved after the rain' }) });
    expect(screen.getByText(/why it could not wait/i)).toBeInTheDocument();
    expect(screen.getByText(/the retaining wall has moved/i)).toBeInTheDocument();
  });

  it('shows the photos of the paper SIM first, in page order, and opens other files on request', () => {
    setup({ files: [file({ id: 'a', originalFilename: 'overview.jpg' }), file({ id: 'b', kind: 'sim_page', simPageNumber: 7 }), file({ id: 'c', kind: 'sim_page', simPageNumber: 2 }), file({ id: 'd', mimeType: 'application/pdf', originalFilename: 'minutes.pdf' })] });
    const files = within(screen.getByRole('region', { name: /files/i })).getAllByRole('listitem');
    expect(files.map((item) => item.textContent)).toEqual([
      expect.stringContaining('SIM page 2'),
      expect.stringContaining('SIM page 7'),
      expect.stringContaining('overview.jpg'),
      expect.stringContaining('minutes.pdf'),
    ]);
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

  it('attaches ordinary files without a page number', async () => {
    const { onAddFiles, user } = setup();
    const photo = new File(['x'], 'overview.jpg', { type: 'image/jpeg' });
    await user.upload(screen.getByTestId('evidence-files'), photo);
    await user.click(screen.getByRole('button', { name: /attach 1 file/i }));
    expect(onAddFiles).toHaveBeenCalledWith([photo], { simPage: false });
  });

  it('shows each entry\'s own photos under it, and lets a video or PDF be opened', () => {
    setup({
      entryFiles: {
        o1: [file({ id: 'photo-1', originalFilename: 'wide-shot.jpg' }), file({ id: 'clip-1', mimeType: 'video/mp4', originalFilename: 'clip.mp4' })],
        d1: [file({ id: 'photo-2', originalFilename: 'close-up.jpg' })],
      },
    });
    const observationCard = screen.getByText('OBS-0001').closest('li')!;
    expect(within(observationCard).getByRole('img', { name: 'wide-shot.jpg' })).toBeInTheDocument();
    expect(within(observationCard).getByRole('button', { name: /video/i })).toBeInTheDocument();
    const defectCard = screen.getByText('DEF-0001').closest('li')!;
    expect(within(defectCard).getByRole('img', { name: 'close-up.jpg' })).toBeInTheDocument();
    expect(within(screen.getByText('INS-0001').closest('li')!).queryByRole('img')).toBeNull();
  });
});
