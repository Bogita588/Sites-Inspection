import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { PaperManual } from '@/components/sim/PaperManual';
import type { ApiAttachment } from '@/types/api';

const openFile = vi.fn();
const downloadAttachment = vi.fn();
vi.mock('@/lib/download', () => ({ downloadAttachment: (...args: unknown[]) => downloadAttachment(...args) }));
vi.mock('@/lib/open-file', () => ({ openFile: (...args: unknown[]) => openFile(...args) }));
vi.mock('@/components/ui/AttachmentImage', () => ({ AttachmentImage: ({ attachmentId }: { attachmentId: string }) => <div role="img" aria-label="photo" data-id={attachmentId} /> }));
vi.mock('@/components/ui/ImageViewer', () => ({
  ImageViewer: ({ items, index }: { items: { id: string; name: string; caption?: string }[]; index: number }) => <div data-testid="viewer">{`${items[index]!.id}|${items.length}|${items[index]!.caption ?? ''}`}</div>,
}));
vi.setConfig({ testTimeout: 30_000 });
beforeEach(() => {
  openFile.mockClear();
  downloadAttachment.mockClear();
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:preview', revokeObjectURL: () => {} }));
});

const page = (id: string, n: number | null, over: Partial<ApiAttachment> = {}): ApiAttachment =>
  ({ id, originalFilename: `page-${id}.jpg`, mimeType: 'image/jpeg', sizeBytes: 2000, kind: 'sim_page', simPageNumber: n, createdAt: '2026-11-10T08:00:00Z', ...over }) as ApiAttachment;
const photo = (name: string, type = 'image/jpeg') => new File([new Uint8Array(1000)], name, { type });

function setup(over: Partial<React.ComponentProps<typeof PaperManual>> = {}) {
  const onFile = vi.fn().mockResolvedValue([]);
  const onUpdate = vi.fn().mockResolvedValue(undefined);
  render(<PaperManual projectId="p" files={[]} canFile onFile={onFile} onUpdate={onUpdate} {...over} />);
  return { onFile, onUpdate, user: userEvent.setup({ delay: null }) };
}
const choose = (testId: 'paper-camera' | 'paper-files', ...files: File[]) => fireEvent.change(screen.getByTestId(testId), { target: { files } });

describe('the filed pages', () => {
  it('shows each page by its number, in order, with who signed it and when', () => {
    setup({
      files: [
        page('b', 3, { signatoryName: 'Peter Mwangi', signatoryRole: 'Site agent', signatoryOrganisation: 'Kijani Builders', signedOn: '2026-11-10' }),
        page('a', 1),
        page('c', 2, { signedOn: '2026-11-11' }),
      ],
    });
    const cards = within(screen.getByRole('list', { name: /pages of the paper manual/i })).getAllByRole('listitem');
    expect(cards.map((card) => within(card).getByText(/^Page \d/).textContent)).toEqual(['Page 1', 'Page 2', 'Page 3']);
    expect(cards[0]).toHaveTextContent('Nobody named');
    expect(cards[1]).toHaveTextContent('Signed 11 Nov 2026');
    expect(cards[2]).toHaveTextContent('Signed by Peter Mwangi, Site agent, Kijani Builders, 10 Nov 2026');
    expect(screen.getByRole('heading', { name: /paper manual/i })).toHaveTextContent('(3 pages)');
  });

  it('counts one page in the singular', () => {
    setup({ files: [page('a', 1)] });
    expect(screen.getByRole('heading', { name: /paper manual/i })).toHaveTextContent('(1 page)');
  });

  it('opens a photo of a page full size, with its number and who signed it', async () => {
    const { user } = setup({ files: [page('a', 1), page('b', 2, { signatoryName: 'Peter Mwangi' })] });
    await user.click(screen.getByRole('button', { name: /open page 2/i }));
    expect(screen.getByTestId('viewer')).toHaveTextContent('b|2|Page 2 · signed by Peter Mwangi');
  });

  it('opens a PDF page in a new tab, and saves a HEIC photo that no browser can show as a download', async () => {
    const { user } = setup({ files: [page('a', 1, { mimeType: 'application/pdf', originalFilename: 'scan.pdf' }), page('b', 2, { mimeType: 'image/heic' })] });
    expect(screen.getByText('PDF: open')).toBeInTheDocument();
    expect(screen.getByText('Download')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /open page 1/i }));
    await user.click(screen.getByRole('button', { name: /open page 2/i }));
    expect(openFile).toHaveBeenCalledWith('p', 'a');
    expect(downloadAttachment).toHaveBeenCalledWith('p', 'b', 'page-b.jpg');
    expect(openFile).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('viewer')).toBeNull();
  });

  it('lists the other files of the inspection apart from the pages', () => {
    setup({ files: [page('a', 1), page('x', null, { kind: 'evidence', originalFilename: 'delivery.jpg' })] });
    expect(screen.getByText(/other files on this inspection/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /open photo delivery\.jpg/i })).toBeInTheDocument();
  });

  it('says what to do when no page has been filed, according to whether the person may file', () => {
    const first = render(<PaperManual projectId="p" files={[]} canFile onFile={vi.fn()} onUpdate={vi.fn()} />);
    expect(screen.getByText(/photograph the first page of the paper manual with take photo/i)).toBeInTheDocument();
    first.unmount();
    render(<PaperManual projectId="p" files={[]} canFile={false} onFile={vi.fn()} onUpdate={vi.fn()} />);
    expect(screen.getByText(/no page of the paper manual has been filed for this inspection yet/i)).toBeInTheDocument();
  });

  it('offers nobody who may not file a way to add or correct a page', () => {
    setup({ canFile: false, files: [page('a', 1)] });
    expect(screen.queryByRole('button', { name: /take photo|upload pages/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /edit details/i })).toBeNull();
  });
});

describe('photographing and filing pages', () => {
  it('offers Take photo and Upload pages at the top', () => {
    setup();
    expect(screen.getByRole('button', { name: /take photo/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /upload pages/i })).toBeInTheDocument();
    expect(screen.getByTestId('paper-camera')).toHaveAttribute('capture', 'environment');
    expect(screen.getByTestId('paper-files')).toHaveAttribute('multiple');
  });

  it('numbers the new pages for you, after the ones already filed, and in order', () => {
    setup({ files: [page('a', 1), page('b', 2)] });
    choose('paper-files', photo('one.jpg'), photo('two.jpg'));
    expect(screen.getByLabelText('Page number of one.jpg')).toHaveValue(3);
    expect(screen.getByLabelText('Page number of two.jpg')).toHaveValue(4);
    expect(screen.getByText(/2 pages ready to file/i)).toBeInTheDocument();
  });

  it('starts at page 1 when nothing has been filed, and carries on when more are taken', () => {
    setup();
    choose('paper-camera', photo('a.jpg'));
    choose('paper-camera', photo('b.jpg'));
    expect(screen.getByLabelText('Page number of a.jpg')).toHaveValue(1);
    expect(screen.getByLabelText('Page number of b.jpg')).toHaveValue(2);
  });

  it('lets the number be corrected, and a page be taken off again', async () => {
    const { user } = setup();
    choose('paper-files', photo('a.jpg'), photo('b.jpg'));
    fireEvent.change(screen.getByLabelText('Page number of a.jpg'), { target: { value: '9' } });
    expect(screen.getByLabelText('Page number of a.jpg')).toHaveValue(9);
    await user.click(screen.getByRole('button', { name: /remove b\.jpg/i }));
    expect(screen.queryByLabelText('Page number of b.jpg')).toBeNull();
  });

  it('refuses a file that is not a photo or a PDF, saying which', () => {
    setup();
    choose('paper-files', new File(['x'], 'notes.zip', { type: 'application/zip' }));
    expect(screen.getByRole('alert')).toHaveTextContent(/notes\.zip/);
    expect(screen.queryByText(/ready to file/i)).toBeNull();
  });

  it('files the pages with their numbers, and clears the tray when they all arrive', async () => {
    const { onFile, user } = setup();
    choose('paper-files', photo('a.jpg'), photo('b.jpg'));
    await user.click(screen.getByRole('button', { name: /file these 2 pages/i }));
    expect(onFile).toHaveBeenCalledTimes(1);
    const items = onFile.mock.calls[0]![0] as { file: File; pageNumber: string }[];
    expect(items.map((item) => [item.file.name, item.pageNumber])).toEqual([['a.jpg', '1'], ['b.jpg', '2']]);
    await vi.waitFor(() => expect(screen.queryByText(/ready to file/i)).toBeNull());
  });

  it('keeps the pages that failed in the tray to be tried again, and clears the ones that arrived', async () => {
    const onFile = vi.fn().mockResolvedValue([1]);
    const { user } = setup({ onFile });
    choose('paper-files', photo('a.jpg'), photo('b.jpg'));
    await user.click(screen.getByRole('button', { name: /file these 2 pages/i }));
    await vi.waitFor(() => expect(screen.queryByLabelText('Page number of a.jpg')).toBeNull());
    expect(screen.getByLabelText('Page number of b.jpg')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /file this page/i })).toBeInTheDocument();
  });

  it('will not file a page without a valid number, and points to it', async () => {
    const { onFile, user } = setup();
    choose('paper-files', photo('a.jpg'));
    fireEvent.change(screen.getByLabelText('Page number of a.jpg'), { target: { value: '0' } });
    await user.click(screen.getByRole('button', { name: /file this page/i }));
    expect(onFile).not.toHaveBeenCalled();
    expect(screen.getAllByRole('alert').map((alert) => alert.textContent).join(' ')).toMatch(/number from 1 to 9999/i);
  });

  it('can be cancelled, which files nothing', async () => {
    const { onFile, user } = setup();
    choose('paper-files', photo('a.jpg'));
    await user.click(screen.getByRole('button', { name: /^cancel$/i }));
    expect(screen.queryByText(/ready to file/i)).toBeNull();
    expect(onFile).not.toHaveBeenCalled();
  });
});

describe('saying who signed a page', () => {
  it('is folded away, and optional: a page is filed without it', async () => {
    const { onFile, user } = setup();
    choose('paper-files', photo('a.jpg'));
    expect(screen.queryByText('Organisation')).toBeNull();
    await user.click(screen.getByRole('button', { name: /file this page/i }));
    const [item] = onFile.mock.calls[0]![0] as { signatoryName: string }[];
    expect(item!.signatoryName).toBe('');
  });

  it('opens on request, and is filed with the page', async () => {
    const { onFile, user } = setup();
    choose('paper-files', photo('a.jpg'));
    await user.click(screen.getByRole('button', { name: /who signed it\? \(optional\)/i }));
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Peter Mwangi' } });
    fireEvent.change(screen.getByLabelText('Organisation'), { target: { value: 'Kijani Builders' } });
    fireEvent.change(screen.getByLabelText('Role'), { target: { value: 'Site agent' } });
    fireEvent.change(screen.getByLabelText('Date signed'), { target: { value: '2026-11-10' } });
    await user.click(screen.getByRole('button', { name: /file this page/i }));
    expect(onFile.mock.calls[0]![0]).toEqual([expect.objectContaining({ signatoryName: 'Peter Mwangi', signatoryOrganisation: 'Kijani Builders', signatoryRole: 'Site agent', signedOn: '2026-11-10', pageNumber: '1' })]);
  });

  it('keeps each page\'s signatory apart', async () => {
    const { onFile, user } = setup();
    choose('paper-files', photo('a.jpg'), photo('b.jpg'));
    const toggles = screen.getAllByRole('button', { name: /who signed it\? \(optional\)/i });
    await user.click(toggles[1]!);
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Second signatory' } });
    await user.click(screen.getByRole('button', { name: /file these 2 pages/i }));
    const items = onFile.mock.calls[0]![0] as { signatoryName: string }[];
    expect(items.map((item) => item.signatoryName)).toEqual(['', 'Second signatory']);
  });
});

describe('correcting a filed page', () => {
  it('opens its details as they are now', async () => {
    const { user } = setup({ files: [page('a', 4, { signatoryName: 'Peter Mwangi', signatoryRole: 'Site agent', signedOn: '2026-11-10' })] });
    await user.click(screen.getByRole('button', { name: /edit details of page 4/i }));
    expect(screen.getByLabelText('Page number')).toHaveValue(4);
    expect(screen.getByLabelText('Name')).toHaveValue('Peter Mwangi');
    expect(screen.getByLabelText('Role')).toHaveValue('Site agent');
    expect(screen.getByLabelText('Date signed')).toHaveValue('2026-11-10');
  });

  it('sends only what changed', async () => {
    const { onUpdate, user } = setup({ files: [page('a', 4, { signatoryName: 'Peter Mwangi' })] });
    await user.click(screen.getByRole('button', { name: /edit details of page 4/i }));
    fireEvent.change(screen.getByLabelText('Role'), { target: { value: 'Site agent' } });
    await user.click(screen.getByRole('button', { name: /^save$/i }));
    await vi.waitFor(() => expect(onUpdate).toHaveBeenCalled());
    expect(onUpdate).toHaveBeenCalledWith('a', { signatoryRole: 'Site agent' });
  });

  it('clears a detail that is emptied', async () => {
    const { onUpdate, user } = setup({ files: [page('a', 4, { signatoryName: 'Peter Mwangi', signedOn: '2026-11-10' })] });
    await user.click(screen.getByRole('button', { name: /edit details of page 4/i }));
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: '' } });
    fireEvent.change(screen.getByLabelText('Date signed'), { target: { value: '' } });
    await user.click(screen.getByRole('button', { name: /^save$/i }));
    await vi.waitFor(() => expect(onUpdate).toHaveBeenCalled());
    expect(onUpdate).toHaveBeenCalledWith('a', { signatoryName: null, signedOn: null });
  });

  it('changes the page number', async () => {
    const { onUpdate, user } = setup({ files: [page('a', 4)] });
    await user.click(screen.getByRole('button', { name: /edit details of page 4/i }));
    fireEvent.change(screen.getByLabelText('Page number'), { target: { value: '5' } });
    await user.click(screen.getByRole('button', { name: /^save$/i }));
    await vi.waitFor(() => expect(onUpdate).toHaveBeenCalledWith('a', { simPageNumber: 5 }));
  });

  it('asks for a change first, and for a valid number', async () => {
    const { onUpdate, user } = setup({ files: [page('a', 4)] });
    await user.click(screen.getByRole('button', { name: /edit details of page 4/i }));
    await user.click(screen.getByRole('button', { name: /^save$/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/change something first/i);
    fireEvent.change(screen.getByLabelText('Page number'), { target: { value: '0' } });
    await user.click(screen.getByRole('button', { name: /^save$/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/number from 1 to 9999/i);
    expect(onUpdate).not.toHaveBeenCalled();
  });

  it('stays open with what was typed when the server refuses', async () => {
    const onUpdate = vi.fn().mockRejectedValue(new Error('refused'));
    const { user } = setup({ files: [page('a', 4)], onUpdate });
    await user.click(screen.getByRole('button', { name: /edit details of page 4/i }));
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Peter Mwangi' } });
    await user.click(screen.getByRole('button', { name: /^save$/i }));
    await vi.waitFor(() => expect(onUpdate).toHaveBeenCalled());
    expect(screen.getByLabelText('Name')).toHaveValue('Peter Mwangi');
    expect(screen.getByRole('button', { name: /^save$/i })).toBeEnabled();
  });
});
