import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { SimIndexView, sortPages } from '@/components/sim/SimIndexView';
import type { ApiSimIndexEntry, SiteVisitStatus } from '@/types/api';

vi.mock('@/components/ui/AttachmentImage', () => ({
  AttachmentImage: ({ attachmentId, alt }: { attachmentId: string; alt: string }) => <div role="img" aria-label={alt} data-attachment={attachmentId} />,
}));
const downloadBook = vi.fn();
vi.mock('@/lib/download', () => ({ downloadSimBookPdf: (...args: unknown[]) => downloadBook(...args), downloadSimPagePdf: vi.fn() }));
vi.setConfig({ testTimeout: 30_000 });

const page = (id: string, status: SiteVisitStatus, over: Partial<ApiSimIndexEntry> = {}): ApiSimIndexEntry =>
  ({
    id, reference: `SV-000${id}`, visitType: 'routine', status, purpose: `Purpose of inspection ${id}`, locationText: null, scheduledAt: null, completedAt: null,
    createdAt: `2026-11-0${id}T08:00:00Z`, counts: { observations: 2, instructions: 1, pages: 0 }, coverAttachmentId: null, canWrite: false, canClose: false, attendees: [], ...over,
  }) as unknown as ApiSimIndexEntry;

function setup(pages: ApiSimIndexEntry[], over: Partial<React.ComponentProps<typeof SimIndexView>> = {}) {
  const onOpen = vi.fn();
  const onClosePage = vi.fn();
  render(<SimIndexView projectId="p" pages={pages} mayOpen onOpen={onOpen} onClosePage={onClosePage} {...over} />);
  return { onOpen, onClosePage, user: userEvent.setup({ delay: null }) };
}

describe('the list of a project\'s inspections', () => {
  it('puts open pages first, then closed ones, newest first within each', () => {
    const sorted = sortPages([page('1', 'closed'), page('2', 'open'), page('3', 'open'), page('4', 'closed')]);
    expect(sorted.map((entry) => entry.id)).toEqual(['3', '2', '4', '1']);
  });

  it('reads the old request and approval statuses as open or closed', () => {
    setup([page('1', 'requested'), page('2', 'approved'), page('3', 'completed'), page('4', 'rejected'), page('5', 'cancelled')]);
    expect(screen.getByRole('button', { name: 'Open (2)' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Closed (3)' })).toBeInTheDocument();
  });

  it('shows each inspection with its state and how much was recorded, with no word about defects or approval', () => {
    setup([page('1', 'open'), page('2', 'closed')]);
    const open = screen.getByText('Purpose of inspection 1').closest('li')!;
    expect(within(open).getByText('Open')).toBeInTheDocument();
    expect(within(open).getByText('2 observations · 1 instructions · 0 paper pages')).toBeInTheDocument();
    expect(within(screen.getByText('Purpose of inspection 2').closest('li')!).getByText('Closed')).toBeInTheDocument();
    expect(screen.queryByText(/defects|waiting for the pm|approve/i)).toBeNull();
  });

  it('tells people who may write that they may, and links each card to its page', () => {
    setup([page('1', 'open', { canWrite: true }), page('2', 'closed')]);
    expect(within(screen.getByText('Purpose of inspection 1').closest('li')!).getByRole('link', { name: /open and write/i })).toHaveAttribute('href', '/projects/p/sim/1');
    expect(within(screen.getByText('Purpose of inspection 2').closest('li')!).getByRole('link', { name: /open page/i })).toHaveAttribute('href', '/projects/p/sim/2');
  });

  it('offers a way to close an inspection only where the viewer may', async () => {
    const { onClosePage, user } = setup([page('1', 'open', { canWrite: true, canClose: true }), page('2', 'open', { canWrite: true })]);
    const buttons = screen.getAllByRole('button', { name: /close inspection/i });
    expect(buttons).toHaveLength(1);
    await user.click(buttons[0]!);
    expect(onClosePage).toHaveBeenCalledWith(expect.objectContaining({ id: '1' }));
  });

  it('offers a new inspection to those who may open one, and to nobody else', async () => {
    const writer = setup([page('1', 'open')]);
    await writer.user.click(screen.getByRole('button', { name: /new inspection/i }));
    expect(writer.onOpen).toHaveBeenCalledTimes(1);
  });

  it('shows the client, who may not open one, no button for it', () => {
    setup([page('1', 'open')], { mayOpen: false });
    expect(screen.queryByRole('button', { name: /new inspection/i })).toBeNull();
  });

  it('filters by open or closed, with the counts shown', async () => {
    const { user } = setup([page('1', 'open'), page('2', 'closed'), page('3', 'closed')]);
    expect(screen.getByRole('button', { name: 'All (3)' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Closed (2)' }));
    expect(screen.queryByText('Purpose of inspection 1')).toBeNull();
    expect(screen.getByText('Purpose of inspection 2')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Open (1)' }));
    expect(screen.getByText('Purpose of inspection 1')).toBeInTheDocument();
    expect(screen.queryByText('Purpose of inspection 2')).toBeNull();
  });

  it('explains what to do when there are no inspections, according to who is looking', () => {
    const { unmount } = render(<SimIndexView projectId="p" pages={[]} mayOpen onOpen={() => {}} onClosePage={() => {}} />);
    expect(screen.getByText(/open the first inspection/i)).toBeInTheDocument();
    unmount();
    render(<SimIndexView projectId="p" pages={[]} mayOpen={false} onOpen={() => {}} onClosePage={() => {}} />);
    expect(screen.getByText(/when an inspection is opened, its page appears here/i)).toBeInTheDocument();
  });

  it('shows the first photo of the paper manual as each inspection\'s cover, and says when there is none', () => {
    setup([page('1', 'open', { coverAttachmentId: 'photo-1', counts: { observations: 0, instructions: 0, pages: 3 } }), page('2', 'open')]);
    const withCover = screen.getByText('Purpose of inspection 1').closest('li')!;
    expect(within(withCover).getByRole('img', { name: /first page of the paper manual for sv-0001/i })).toHaveAttribute('data-attachment', 'photo-1');
    const without = screen.getByText('Purpose of inspection 2').closest('li')!;
    expect(within(without).queryByRole('img')).toBeNull();
    expect(within(without).getByText(/no paper pages yet/i)).toBeInTheDocument();
  });

  it('counts the paper pages, in the singular for one', () => {
    setup([page('1', 'open', { counts: { observations: 1, instructions: 0, pages: 1 } }), page('2', 'open', { counts: { observations: 1, instructions: 0, pages: 4 } })]);
    expect(within(screen.getByText('Purpose of inspection 1').closest('li')!).getByText('1 observations · 0 instructions · 1 paper page')).toBeInTheDocument();
    expect(within(screen.getByText('Purpose of inspection 2').closest('li')!).getByText('1 observations · 0 instructions · 4 paper pages')).toBeInTheDocument();
  });
});

describe('printing the whole book', () => {
  it('offers the book as a PDF to everyone, the client included, once there is an inspection', () => {
    setup([page('1', 'open')], { mayOpen: false });
    expect(screen.getByRole('button', { name: /download book \(pdf\)/i })).toBeInTheDocument();
  });

  it('offers nothing to print while the book is empty', () => {
    setup([]);
    expect(screen.queryByRole('button', { name: /download book/i })).toBeNull();
  });

  it('prints every inspection, with the paper manual pages, when no days are chosen', async () => {
    downloadBook.mockReset().mockResolvedValue(undefined);
    const { user } = setup([page('1', 'open')]);
    await user.click(screen.getByRole('button', { name: /download book/i }));
    const dialog = screen.getByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Download PDF' }));
    expect(downloadBook).toHaveBeenCalledWith('p', { scans: true }, 'Site-Instruction-Book');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('prints only the chosen days, and leaves the paper manual pages out when unticked', async () => {
    downloadBook.mockReset().mockResolvedValue(undefined);
    const { user } = setup([page('1', 'open')]);
    await user.click(screen.getByRole('button', { name: /download book/i }));
    const dialog = screen.getByRole('dialog');
    await user.type(within(dialog).getByLabelText(/^from/i), '2026-11-01');
    await user.type(within(dialog).getByLabelText(/^to/i), '2026-11-30');
    await user.click(within(dialog).getByRole('checkbox', { name: /paper manual pages/i }));
    await user.click(within(dialog).getByRole('button', { name: 'Download PDF' }));
    expect(downloadBook).toHaveBeenCalledWith('p', { from: '2026-11-01', to: '2026-11-30', scans: false }, 'Site-Instruction-Book');
  });

  it('will not send a first day that is after the last day', async () => {
    downloadBook.mockReset();
    const { user } = setup([page('1', 'open')]);
    await user.click(screen.getByRole('button', { name: /download book/i }));
    const dialog = screen.getByRole('dialog');
    await user.type(within(dialog).getByLabelText(/^from/i), '2026-11-30');
    await user.type(within(dialog).getByLabelText(/^to/i), '2026-11-01');
    await user.click(within(dialog).getByRole('button', { name: 'Download PDF' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(/cannot be after/i);
    expect(downloadBook).not.toHaveBeenCalled();
  });

  it('says what went wrong, and stays open to try again', async () => {
    downloadBook.mockReset().mockRejectedValueOnce(new Error('There are no inspections to print for these dates.'));
    const { user } = setup([page('1', 'open')]);
    await user.click(screen.getByRole('button', { name: /download book/i }));
    const dialog = screen.getByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Download PDF' }));
    expect(await within(dialog).findByRole('alert')).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Download PDF' })).toBeEnabled();
  });

  it('reminds the person how many instructions wait for them, with a way straight to them', () => {
    setup([page('1', 'open')], { waiting: 3 });
    const reminder = screen.getByRole('region', { name: 'Waiting for you' });
    expect(within(reminder).getByText('3 instructions are waiting for you')).toBeInTheDocument();
    expect(within(reminder).getByRole('link', { name: 'Show them' })).toHaveAttribute('href', '/projects/p/sim/instructions?waiting=1');
  });

  it('says nothing when nothing waits', () => {
    setup([page('1', 'open')], { waiting: 0 });
    expect(screen.queryByRole('region', { name: 'Waiting for you' })).toBeNull();
  });

  it('marks the inspections that have something waiting on the person, with how many, and puts them first', () => {
    const waiting = { ...page('1', 'closed'), awaitingYou: 2 } as ApiSimIndexEntry;
    expect(sortPages([page('2', 'open'), waiting])[0]?.id).toBe(waiting.id);
    setup([page('2', 'open'), waiting]);
    expect(screen.getByText('2 waiting for you')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open and act' })).toBeInTheDocument();
  });
});

describe('scheduled inspections in the list', () => {
  it('counts them apart from open and closed, and keeps cancelled ones with the closed', () => {
    setup([page('1', 'scheduled'), page('2', 'open'), page('3', 'closed'), page('4', 'cancelled')]);
    expect(screen.getByRole('button', { name: 'Scheduled (1)' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Open (1)' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Closed (2)' })).toBeInTheDocument();
  });

  it('offers Start on site and Cancel where the viewer may, and calls them with the page', async () => {
    const onStart = vi.fn();
    const onCancelPage = vi.fn();
    const { user } = setup([page('1', 'scheduled', { canStart: true, canCancel: true, scheduledAt: '2999-01-01T08:00:00Z' })], { onStart, onCancelPage });
    await user.click(screen.getByRole('button', { name: 'Start on site' }));
    await user.click(screen.getByRole('button', { name: 'Cancel inspection' }));
    expect(onStart).toHaveBeenCalledWith(expect.objectContaining({ id: '1' }));
    expect(onCancelPage).toHaveBeenCalledWith(expect.objectContaining({ id: '1' }));
    expect(screen.queryByText('Overdue')).toBeNull();
  });

  it('labels a scheduled inspection whose date has passed as overdue, and shows who closed a closed one', () => {
    setup([page('1', 'scheduled', { scheduledAt: '2020-01-01T08:00:00Z' }), page('2', 'closed', { completedAt: '2026-11-05T10:00:00Z', decidedBy: 'u1' })], { closedByName: (id) => (id === 'u1' ? 'Jane Mwangi' : undefined) });
    expect(screen.getByText('Overdue')).toBeInTheDocument();
    expect(screen.getByText(/by Jane Mwangi/)).toBeInTheDocument();
  });
});
