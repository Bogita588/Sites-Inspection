import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { SimPageView } from '@/components/sim/SimPageView';
import type { ApiAttachment, ProjectOrganisation, SiteReportKind } from '@/types/api';
import type { Observation, SiteInstruction, SiteVisit } from '@/types/view';

vi.mock('@/components/ui/AttachmentImage', () => ({ AttachmentImage: ({ alt }: { alt: string }) => <div role="img" aria-label={alt} /> }));
vi.mock('@/components/ui/ImageViewer', () => ({ ImageViewer: () => <div data-testid="viewer" /> }));
vi.mock('@/lib/open-file', () => ({ openFile: vi.fn() }));
vi.setConfig({ testTimeout: 30_000 });

const visit = (over: Partial<SiteVisit> = {}): SiteVisit =>
  ({
    id: 'v1', projectId: 'p', reference: 'SV-0004', visitType: 'routine', status: 'open', purpose: 'Pre-pour inspection of the Level 3 slab', locationText: 'Level 3', constructionStage: 'Superstructure',
    scheduledAt: '2026-11-12T08:00:00Z', requestedBy: { userId: 'u1', fullName: 'Clerk Wanjiru', role: 'clerk_of_works' }, attendees: [], reportKinds: [], createdAt: '2026-11-10T08:00:00Z', version: 2, ...over,
  }) as SiteVisit;

const person = { userId: 'u2', fullName: 'Consultant Otieno', role: 'consultant' };
const observation = (over: Partial<Observation> = {}) => ({ id: 'o1', reference: 'OBS-0001', description: 'Honeycombing at column C4', visibility: 'all_parties', sourceKey: 'architecture', locationText: 'Column C4', recordedBy: person, recordedAt: '2026-11-10T09:00:00Z', version: 1, ...over }) as unknown as Observation;
const instruction = (over: Partial<SiteInstruction> = {}) => ({ id: 'i1', reference: 'INS-0001', title: 'Repair column C4', body: 'Break out and repair', status: 'issued', visibility: 'all_parties', instructionType: 'quality_testing', createdBy: person, issuedBy: person, ...over }) as unknown as SiteInstruction;
const file = (over: Partial<ApiAttachment>): ApiAttachment => ({ id: 'f', originalFilename: 'photo.jpg', mimeType: 'image/jpeg', sizeBytes: 2048, kind: 'evidence', simPageNumber: null, createdAt: '2026-11-10T10:00:00Z', ...over }) as ApiAttachment;
const ORGS = [
  { id: 'po1', organisationName: 'Kijani Builders', projectRole: 'contractor' },
  { id: 'po2', organisationName: 'Plenge Consult', projectRole: 'consultant' },
] as ProjectOrganisation[];
const SOURCES: Record<string, string> = { architecture: 'Architecture', clerk_of_works: 'Clerk of works' };

function setup(over: Partial<React.ComponentProps<typeof SimPageView>> = {}) {
  const handlers = {
    onEditObservation: vi.fn(),
    onEditInstruction: vi.fn(),
    onSetReportKinds: vi.fn().mockResolvedValue(undefined),
    onCloseInspection: vi.fn(),
    onFilePages: vi.fn().mockResolvedValue([]),
    onUpdatePage: vi.fn().mockResolvedValue(undefined),
  };
  render(
    <SimPageView
      projectId="p"
      project={{ name: 'Karen Villas', organisations: ORGS }}
      visit={visit()}
      canWrite
      canClose={false}
      lockedReason={null}
      observations={[observation()]}
      instructions={[instruction()]}
      sourceOf={(key) => (key ? (SOURCES[key] ?? null) : null)}
      files={[]}
      sections={{ observations: true, instructions: true }}
      canFilePages
      {...handlers}
      {...over}
    />,
  );
  return { ...handlers, user: userEvent.setup({ delay: null }) };
}

describe('the top of the sheet: what it is', () => {
  it('offers the page as a PDF to everyone who can open it, the client and the contractor included', () => {
    setup({ canWrite: false, canClose: false });
    expect(screen.getByRole('button', { name: 'Download SV-0004 as PDF' })).toBeInTheDocument();
  });

  it('shows the company (contractor), the project, the date, the number and who reported', () => {
    setup();
    const header = screen.getByRole('banner', { name: /site instruction manual sheet/i });
    const fact = (label: string) => within(header).getByText(label).nextElementSibling!.textContent;
    expect(fact('Company (contractor)')).toBe('Kijani Builders');
    expect(fact('Project')).toBe('Karen Villas');
    expect(fact('Date')).toMatch(/12 Nov 2026/);
    expect(fact('Number')).toBe('SV-0004');
    expect(fact('Reported by')).toBe('Consultant Otieno');
  });

  it('says who reported by the people who issued the instructions on the sheet, and by whoever opened it when there are none', () => {
    const first = render(<div />);
    first.unmount();
    setup({ instructions: [instruction(), instruction({ id: 'i2', issuedBy: { userId: 'u3', fullName: 'Clerk Wanjiru', role: 'clerk_of_works' } as never })] });
    expect(screen.getByText('Reported by').nextElementSibling!.textContent).toBe('Consultant Otieno, Clerk Wanjiru');
  });

  it('falls back to whoever opened the inspection when no instruction is listed', () => {
    setup({ instructions: [] });
    expect(screen.getByText('Reported by').nextElementSibling!.textContent).toBe('Clerk Wanjiru');
  });

  it('names more than one contractor, and says when there is none', () => {
    setup({ project: { name: 'Karen Villas', organisations: [...ORGS, { id: 'po3', organisationName: 'Mwangi Civil', projectRole: 'contractor' } as ProjectOrganisation] } });
    expect(screen.getByText('Company (contractor)').nextElementSibling!.textContent).toBe('Kijani Builders, Mwangi Civil');
  });

  it('says there is no contractor on a project without one', () => {
    setup({ project: { name: 'Karen Villas', organisations: [ORGS[1]!] } });
    expect(screen.getByText('Company (contractor)').nextElementSibling!.textContent).toMatch(/no contractor/i);
  });

  it('shows what the inspection is for, its state and its kind, and goes back to the Site Instruction Book', () => {
    setup();
    expect(screen.getByRole('heading', { level: 1, name: /pre-pour inspection of the level 3 slab/i })).toBeInTheDocument();
    expect(screen.getByText('Open')).toBeInTheDocument();
    expect(screen.getByText('Routine inspection')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /site instruction book/i })).toHaveAttribute('href', '/projects/p/sim');
  });

  it('shows an emergency\'s reason', () => {
    setup({ visit: visit({ visitType: 'emergency', emergencyReason: 'The retaining wall has moved' }) });
    expect(screen.getByText(/why it could not wait/i)).toBeInTheDocument();
    expect(screen.getByText('The retaining wall has moved')).toBeInTheDocument();
  });

  it('offers the project manager Close inspection, and nobody else', async () => {
    const manager = setup({ canClose: true, canWrite: false, canFilePages: false });
    await manager.user.click(screen.getByRole('button', { name: /close inspection/i }));
    expect(manager.onCloseInspection).toHaveBeenCalledTimes(1);
  });

  it('has no Add to this page button: observations and instructions are added in their own sections', () => {
    setup();
    expect(screen.queryByRole('button', { name: /add to this page|add entry/i })).toBeNull();
  });
});

describe('the checklist: site report, site instructions, site incident', () => {
  const box = (name: string) => screen.getByRole('checkbox', { name });

  it('is optional, and shows what the sheet is ticked as', () => {
    setup({ visit: visit({ reportKinds: ['site_report', 'site_incident'] as SiteReportKind[] }) });
    expect(box('Site report')).toBeChecked();
    expect(box('Site instructions')).not.toBeChecked();
    expect(box('Site incident')).toBeChecked();
  });

  it('is ticked and unticked by those who write on the sheet, each change sending the whole list', async () => {
    const { onSetReportKinds, user } = setup({ visit: visit({ reportKinds: ['site_report'] as SiteReportKind[] }) });
    await user.click(box('Site instructions'));
    expect(onSetReportKinds).toHaveBeenLastCalledWith(['site_report', 'site_instruction']);
    await user.click(box('Site report'));
    expect(onSetReportKinds).toHaveBeenLastCalledWith([]);
  });

  it('can be read but not changed by everyone else', () => {
    setup({ canWrite: false, visit: visit({ reportKinds: ['site_incident'] as SiteReportKind[] }) });
    for (const name of ['Site report', 'Site instructions', 'Site incident']) expect(box(name)).toBeDisabled();
    expect(box('Site incident')).toBeChecked();
  });
});

describe('the figures', () => {
  const tile = (name: RegExp) => within(screen.getByRole('group', { name: 'Summary' })).getByText(name).parentElement!;

  it('count the observations and the instructions', () => {
    setup({ observations: [observation(), observation({ id: 'o2', reference: 'OBS-0002' })] });
    expect(tile(/^observations$/i)).toHaveTextContent('2');
    expect(tile(/^instructions$/i)).toHaveTextContent('1');
  });

  it('say that who was present is recorded when the inspection is closed', () => {
    setup();
    expect(tile(/present at the site visit/i)).toHaveTextContent(/recorded when the inspection is closed/i);
  });

  it('name who was present once it is closed', () => {
    setup({
      visit: visit({ status: 'closed', completedAt: '2026-11-13T10:00:00Z', attendees: [{ userId: 'u2', fullName: 'Consultant Otieno', role: 'consultant', organisationRole: 'consultant', organisationName: 'Plenge', attendance: 'attended' }] }),
      canWrite: false,
      canFilePages: false,
      lockedReason: 'This inspection is closed, so its Site Instruction Manual page is locked.',
    });
    expect(tile(/present at the site visit/i)).toHaveTextContent('1');
    expect(screen.getByText(/consultant otieno \(attended\)/i)).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(/locked/i);
  });

  it('leave out the figure for a section the role may not see', () => {
    setup({ sections: { observations: true, instructions: false } });
    expect(within(screen.getByRole('group', { name: 'Summary' })).queryByText(/^instructions$/i)).toBeNull();
  });
});

describe('the observations', () => {
  const region = () => screen.getByRole('region', { name: 'Entries' });

  it('has no Add button: the person writes on the page itself, in the area the page gives them', () => {
    setup({ writeArea: <p>Writing area</p> });
    expect(within(region()).queryByRole('button', { name: /add observation|add instruction|write a suggestion/i })).toBeNull();
    expect(within(region()).getByText('Writing area')).toBeInTheDocument();
  });

  it('has no Add button for those who only read', () => {
    setup({ canWrite: false, canFilePages: false, lockedReason: 'Your role can read this Site Instruction Manual page but not write on it.' });
    expect(screen.queryByRole('button', { name: /add observation|add instruction/i })).toBeNull();
    expect(screen.getByRole('status')).toHaveTextContent(/can read this site instruction manual page/i);
  });

  it('lists each observation with an Edit button, which edits that one', async () => {
    const { onEditObservation, user } = setup({ observations: [observation(), observation({ id: 'o2', reference: 'OBS-0002', description: 'Second' })] });
    const edits = within(region()).getAllByRole('button', { name: /^edit observation/i });
    expect(edits).toHaveLength(2);
    await user.click(within(region()).getByRole('button', { name: /edit observation obs-0002/i }));
    expect(onEditObservation).toHaveBeenCalledWith(expect.objectContaining({ id: 'o2' }));
  });

  it('marks an edited observation as Edited, and leaves the others alone', () => {
    setup({ observations: [observation({ version: 3 }), observation({ id: 'o2', reference: 'OBS-0002', version: 1 })] });
    const edited = screen.getByText('OBS-0001').closest('li')!;
    expect(within(edited).getByText('Edited')).toBeInTheDocument();
    expect(within(screen.getByText('OBS-0002').closest('li')!).queryByText('Edited')).toBeNull();
  });

  it('shows no one the audience: every party reads everything, so there is nothing to say', () => {
    setup();
    expect(within(region()).queryByText(/pleng only|internal|contractor & pleng|all parties/i)).toBeNull();
  });

  it('shows where it came from, and its photos and files below it, each openable', () => {
    setup({ entryFiles: { o1: [file({ id: 'photo-1', originalFilename: 'wide-shot.jpg' }), file({ id: 'doc-1', originalFilename: 'test.pdf', mimeType: 'application/pdf' })] } });
    const card = screen.getByText('OBS-0001').closest('li')!;
    expect(within(card).getByText('From: Architecture')).toBeInTheDocument();
    expect(within(card).getByRole('button', { name: /open photo wide-shot\.jpg/i })).toBeInTheDocument();
    expect(within(card).getByRole('button', { name: /open file test\.pdf/i })).toBeInTheDocument();
  });

  it('says so when nothing is written', () => {
    setup({ observations: [], instructions: [] });
    expect(within(region()).getByText(/nothing is written on this page yet/i)).toBeInTheDocument();
  });

  it('numbers the entries in the order they were written and shows who wrote each, with their role', () => {
    setup({ observations: [observation({ recordedAt: '2026-11-12T09:00:00Z' })], instructions: [instruction({ createdAt: '2026-11-12T10:00:00Z' })] });
    const tags = within(region()).getAllByTestId('author-tag');
    expect(tags).toHaveLength(2);
    expect(tags[0]).toHaveTextContent(/Written by Consultant Otieno/);
    expect(within(screen.getByText('OBS-0001').closest('li')!).getByText('1.')).toBeInTheDocument();
    expect(within(screen.getByText('INS-0001').closest('li')!).getByText('2.')).toBeInTheDocument();
  });
});

describe('the instructions', () => {
  const region = () => screen.getByRole('region', { name: 'Entries' });

  it('offers Issue on a draft only, to those who issue, and Issue all drafts at the top', async () => {
    const onIssueDraft = vi.fn();
    const onIssueAllDrafts = vi.fn();
    const { user } = setup({ instructions: [instruction({ id: 'a', reference: 'INS-0001', status: 'draft' }), instruction({ id: 'b', reference: 'INS-0002', status: 'issued' })], onIssueDraft, onIssueAllDrafts });
    expect(screen.queryByRole('button', { name: 'Issue instruction INS-0002' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Issue instruction INS-0001' }));
    expect(onIssueDraft).toHaveBeenCalledWith(expect.objectContaining({ id: 'a' }));
    await user.click(screen.getByRole('button', { name: 'Issue all drafts (1)' }));
    expect(onIssueAllDrafts).toHaveBeenCalledTimes(1);
  });

  it('offers Edit on a draft and on an issued instruction, and on none the contractor has acknowledged', async () => {
    const { onEditInstruction, user } = setup({
      instructions: [instruction({ id: 'a', reference: 'INS-0001', status: 'draft' }), instruction({ id: 'b', reference: 'INS-0002', status: 'issued' }), instruction({ id: 'c', reference: 'INS-0003', status: 'acknowledged' }), instruction({ id: 'd', reference: 'INS-0004', status: 'completed' })],
    });
    expect(within(region()).getAllByRole('button', { name: /^edit instruction/i })).toHaveLength(2);
    await user.click(within(region()).getByRole('button', { name: /edit instruction ins-0001/i }));
    expect(onEditInstruction).toHaveBeenCalledWith(expect.objectContaining({ id: 'a', status: 'draft' }));
    expect(within(screen.getByText('INS-0003').closest('li')!).queryByRole('button', { name: /edit/i })).toBeNull();
  });

  it('marks an edited instruction, shows its type, and says nothing of the BOQ or a financial impact', () => {
    setup({ instructions: [instruction({ amendmentCount: 2, instructionType: 'design_change' })] });
    expect(within(region()).getByText(/edited \u00d72/i)).toBeInTheDocument();
    expect(within(region()).getByText('Design change')).toBeInTheDocument();
    expect(within(region()).queryByText(/boq|financial/i)).toBeNull();
  });

  it('shows its files below it', () => {
    setup({ entryFiles: { i1: [file({ id: 'evidence-1', originalFilename: 'repair.jpg' })] } });
    expect(within(screen.getByText('INS-0001').closest('li')!).getByRole('button', { name: /open photo repair\.jpg/i })).toBeInTheDocument();
  });

  it('is left out for a role that may not see instructions', () => {
    setup({ sections: { observations: true, instructions: false } });
    expect(screen.queryByText('INS-0001')).toBeNull();
  });
});

describe('the paper manual is the last part', () => {
  it('comes after the observations and the instructions', () => {
    setup();
    const instructions = screen.getByRole('region', { name: 'Entries' });
    const manual = screen.getByRole('region', { name: 'Paper manual' });
    expect(instructions.compareDocumentPosition(manual) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('holds several pages, in page order, and lists other files apart', () => {
    setup({ files: [file({ id: 'b', kind: 'sim_page', simPageNumber: 7 }), file({ id: 'a', kind: 'sim_page', simPageNumber: 2 }), file({ id: 'x', originalFilename: 'delivery.jpg' })] });
    const pages = within(screen.getByRole('list', { name: /pages of the paper manual/i })).getAllByRole('listitem');
    expect(pages.map((item) => within(item).getByText(/^Page \d/).textContent)).toEqual(['Page 2', 'Page 7']);
    expect(screen.getByText(/other files on this inspection/i)).toBeInTheDocument();
  });

  it('is filed by those who file it, even when they do not write on the sheet (the project manager)', () => {
    setup({ canWrite: false, canFilePages: true, lockedReason: 'Your role can read this Site Instruction Manual page but not write on it.' });
    expect(screen.getByRole('button', { name: /take photo/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /add observation/i })).toBeNull();
  });

  it('offers to open each instruction, and says in words what is waiting on this person', async () => {
    const onOpenInstruction = vi.fn();
    const { user } = setup({ onOpenInstruction, waitingFor: () => 'Acknowledge it' });
    expect(screen.getByText('Waiting for you: Acknowledge it')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Open instruction INS-0001' }));
    expect(onOpenInstruction).toHaveBeenCalledWith(expect.objectContaining({ id: 'i1' }));
  });

  it('opens an instruction even on a page that is closed to writing, so the thread can go on', () => {
    setup({ canWrite: false, onOpenInstruction: vi.fn() });
    expect(screen.getByRole('button', { name: 'Open instruction INS-0001' })).toBeInTheDocument();
  });

  it('says at the top how many instructions on the page wait for this person, and opens each from there', async () => {
    const onOpenInstruction = vi.fn();
    const { user } = setup({
      instructions: [instruction({ id: 'i1', reference: 'INS-0001', title: 'Repair column C4' }), instruction({ id: 'i2', reference: 'INS-0002', title: 'Test the cubes' })],
      onOpenInstruction,
      waitingFor: (item) => (item.id === 'i1' ? 'Acknowledge it' : null),
    });
    const banner = screen.getByRole('region', { name: 'Waiting for you' });
    expect(within(banner).getByText('1 instruction on this page is waiting for you')).toBeInTheDocument();
    await user.click(within(banner).getByRole('button', { name: 'Acknowledge it: INS-0001' }));
    expect(onOpenInstruction).toHaveBeenCalledWith(expect.objectContaining({ id: 'i1' }));
  });

  it('shows no reminder when nothing waits for this person', () => {
    setup({ onOpenInstruction: vi.fn(), waitingFor: () => null });
    expect(screen.queryByRole('region', { name: 'Waiting for you' })).toBeNull();
  });
});
