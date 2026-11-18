import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { AttachmentImage } from '@/components/ui/AttachmentImage';
import { FileGallery } from '@/components/ui/FileGallery';
import { ImageViewer, type ViewerItem } from '@/components/ui/ImageViewer';
import type { ApiAttachment } from '@/types/api';

const apiMock = vi.fn();
const openFile = vi.fn();
const downloadAttachment = vi.fn();
vi.mock('@/lib/api', () => ({ api: (...args: unknown[]) => apiMock(...args), isApiError: () => false }));
vi.mock('@/lib/open-file', () => ({ openFile: (...args: unknown[]) => openFile(...args) }));
vi.mock('@/lib/download', () => ({ downloadAttachment: (...args: unknown[]) => downloadAttachment(...args) }));
vi.setConfig({ testTimeout: 30_000 });

let links = 0;
beforeEach(() => {
  apiMock.mockReset();
  openFile.mockReset();
  downloadAttachment.mockReset().mockResolvedValue(undefined);
  links = 0;
  apiMock.mockImplementation(async (path: string) => ({ url: `https://files.test/${path.split('/').slice(-2, -1)[0]}?n=${++links}` }));
});

const client = () => new QueryClient({ defaultOptions: { queries: { retry: false } } });
const wrap = (node: React.ReactNode) => <QueryClientProvider client={client()}>{node}</QueryClientProvider>;
const user = () => userEvent.setup({ delay: null });
const ITEMS: ViewerItem[] = [{ id: 'a1', name: 'first.jpg', caption: 'Page 1' }, { id: 'a2', name: 'second.jpg' }, { id: 'a3', name: 'third.jpg' }];

function Harness({ start = 0, onClose = () => {} }: { start?: number; onClose?: () => void }) {
  const [index, setIndex] = useState(start);
  return <ImageViewer projectId="p" items={ITEMS} index={index} onIndexChange={setIndex} onClose={onClose} />;
}

describe('the photo viewer', () => {
  it('shows the photo full size, with its name and caption, and says which of how many it is', async () => {
    render(wrap(<Harness />));
    const image = await screen.findByRole('img', { name: 'first.jpg' });
    expect(image).toHaveAttribute('src', expect.stringContaining('https://files.test/a1'));
    expect(screen.getByRole('dialog', { name: /photo viewer/i })).toBeInTheDocument();
    expect(screen.getByText('Page 1')).toBeInTheDocument();
    expect(screen.getByText('1 of 3')).toBeInTheDocument();
  });

  it('asks for a fresh link every time it opens, so an old page never shows a broken photo', async () => {
    const first = render(wrap(<Harness />));
    await screen.findByRole('img');
    first.unmount();
    render(wrap(<Harness />));
    await screen.findByRole('img');
    expect(apiMock).toHaveBeenCalledTimes(2);
  });

  it('steps to the next and previous photo with the buttons, going round at the ends', async () => {
    render(wrap(<Harness />));
    await screen.findByRole('img', { name: 'first.jpg' });
    await user().click(screen.getByRole('button', { name: /next photo/i }));
    expect(await screen.findByRole('img', { name: 'second.jpg' })).toBeInTheDocument();
    expect(screen.getByText('2 of 3')).toBeInTheDocument();
    await user().click(screen.getByRole('button', { name: /previous photo/i }));
    await user().click(screen.getByRole('button', { name: /previous photo/i }));
    expect(await screen.findByRole('img', { name: 'third.jpg' })).toBeInTheDocument();
  });

  it('steps with the arrow keys and closes with Escape', async () => {
    const onClose = vi.fn();
    render(wrap(<Harness onClose={onClose} />));
    await screen.findByRole('img', { name: 'first.jpg' });
    fireEvent.keyDown(document, { key: 'ArrowRight' });
    expect(await screen.findByRole('img', { name: 'second.jpg' })).toBeInTheDocument();
    fireEvent.keyDown(document, { key: 'ArrowLeft' });
    expect(await screen.findByRole('img', { name: 'first.jpg' })).toBeInTheDocument();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('closes with the close button, and puts focus there to start with', async () => {
    const onClose = vi.fn();
    render(wrap(<Harness onClose={onClose} />));
    const close = screen.getByRole('button', { name: /^close$/i });
    expect(close).toHaveFocus();
    await user().click(close);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('zooms in and out, on the button or on the photo', async () => {
    render(wrap(<Harness />));
    const image = await screen.findByRole('img', { name: 'first.jpg' });
    const zoom = screen.getByRole('button', { name: /zoom in/i });
    expect(zoom).toHaveAttribute('aria-pressed', 'false');
    await user().click(zoom);
    expect(screen.getByRole('button', { name: /fit to screen/i })).toHaveAttribute('aria-pressed', 'true');
    await user().click(image);
    expect(screen.getByRole('button', { name: /zoom in/i })).toBeInTheDocument();
  });

  it('saves the file with Download, and has no way to open the storage address in a new tab', async () => {
    render(wrap(<Harness start={1} />));
    await screen.findByRole('img', { name: 'second.jpg' });
    expect(screen.queryByRole('link')).toBeNull();
    expect(screen.queryByText(/open original/i)).toBeNull();
    await user().click(screen.getByRole('button', { name: /^download$/i }));
    expect(downloadAttachment).toHaveBeenCalledWith('p', 'a2', 'second.jpg');
  });

  it('says why when the download fails, and stays open', async () => {
    downloadAttachment.mockRejectedValueOnce(new Error('No connection'));
    render(wrap(<Harness />));
    await user().click(await screen.findByRole('button', { name: /^download$/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/something went wrong/i);
    expect(screen.getByRole('dialog', { name: /photo viewer/i })).toBeInTheDocument();
  });

  it('shows no arrows or count for a single photo', async () => {
    render(wrap(<ImageViewer projectId="p" items={[ITEMS[0]!]} index={0} onIndexChange={() => {}} onClose={() => {}} />));
    await screen.findByRole('img');
    expect(screen.queryByRole('button', { name: /next photo|previous photo/i })).toBeNull();
    expect(screen.queryByText(/ of /)).toBeNull();
  });

  it('says so, and can try again, when the photo cannot be loaded', async () => {
    apiMock.mockRejectedValueOnce(new Error('gone'));
    render(wrap(<Harness />));
    expect(await screen.findByText(/could not be loaded/i)).toBeInTheDocument();
    await user().click(screen.getByRole('button', { name: /try again/i }));
    expect(await screen.findByRole('img', { name: 'first.jpg' })).toBeInTheDocument();
  });

  it('gets a fresh link once when the one it had has expired, and does not loop', async () => {
    render(wrap(<Harness />));
    const image = await screen.findByRole('img', { name: 'first.jpg' });
    fireEvent.error(image);
    await waitFor(() => expect(apiMock).toHaveBeenCalledTimes(2));
    fireEvent.error(await screen.findByRole('img', { name: 'first.jpg' }));
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(apiMock).toHaveBeenCalledTimes(2);
  });
});

describe('a photo in the middle of a page', () => {
  it('gets a fresh link by itself when the link had expired, once', async () => {
    render(wrap(<AttachmentImage projectId="p" attachmentId="a1" alt="Column C4" />));
    const image = await screen.findByRole('img', { name: 'Column C4' });
    fireEvent.error(image);
    await waitFor(() => expect(apiMock).toHaveBeenCalledTimes(2));
  });

  it('says it is unavailable, and can be tried again with a tap, when the link cannot be had', async () => {
    apiMock.mockRejectedValueOnce(new Error('gone'));
    render(wrap(<AttachmentImage projectId="p" attachmentId="a1" alt="Column C4" />));
    const retry = await screen.findByRole('button', { name: /photo unavailable/i });
    await user().click(retry);
    expect(await screen.findByRole('img', { name: 'Column C4' })).toBeInTheDocument();
  });

  it('says it is unavailable after a second failure to load, and does not keep retrying', async () => {
    render(wrap(<AttachmentImage projectId="p" attachmentId="a1" alt="Column C4" />));
    fireEvent.error(await screen.findByRole('img', { name: 'Column C4' }));
    await waitFor(() => expect(apiMock).toHaveBeenCalledTimes(2));
    fireEvent.error(await screen.findByRole('img', { name: 'Column C4' }));
    expect(await screen.findByRole('button', { name: /photo unavailable/i })).toBeInTheDocument();
    expect(apiMock).toHaveBeenCalledTimes(2);
  });
});

describe('the files of a record', () => {
  const file = (id: string, name: string, mimeType: string, over: Partial<ApiAttachment> = {}): ApiAttachment => ({ id, originalFilename: name, mimeType, sizeBytes: 100, kind: 'evidence', simPageNumber: null, ...over }) as ApiAttachment;

  it('opens a photo full size when it is pressed', async () => {
    render(wrap(<FileGallery projectId="p" files={[file('a1', 'wall.jpg', 'image/jpeg')]} />));
    await user().click(screen.getByRole('button', { name: /open photo wall\.jpg/i }));
    expect(await screen.findByRole('dialog', { name: /photo viewer/i })).toBeInTheDocument();
    expect(await screen.findByRole('img', { name: 'wall.jpg' })).toBeInTheDocument();
  });

  it('opens the photo that was pressed, and steps through the other photos of the record, not its other files', async () => {
    render(wrap(<FileGallery projectId="p" files={[file('a1', 'one.jpg', 'image/jpeg'), file('d1', 'plan.pdf', 'application/pdf'), file('a2', 'two.jpg', 'image/png')]} />));
    await user().click(screen.getByRole('button', { name: /open photo two\.jpg/i }));
    expect(await screen.findByRole('img', { name: 'two.jpg' })).toBeInTheDocument();
    expect(screen.getByText('2 of 2')).toBeInTheDocument();
  });

  it('opens a PDF or a video in a new tab, not in the viewer', async () => {
    render(wrap(<FileGallery projectId="p" files={[file('d1', 'plan.pdf', 'application/pdf'), file('v1', 'clip.mp4', 'video/mp4')]} />));
    await user().click(screen.getByRole('button', { name: /open file plan\.pdf/i }));
    await user().click(screen.getByRole('button', { name: /open video clip\.mp4/i }));
    expect(openFile).toHaveBeenNthCalledWith(1, 'p', 'd1');
    expect(openFile).toHaveBeenNthCalledWith(2, 'p', 'v1');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('offers a HEIC photo, which most browsers cannot show, as a download, so it is never a thumbnail that stays blank', async () => {
    render(wrap(<FileGallery projectId="p" files={[file('h1', 'IMG_0042.heic', 'image/heic')]} />));
    expect(screen.getByText(/photo: download/i)).toBeInTheDocument();
    await user().click(screen.getByRole('button', { name: /open photo img_0042\.heic/i }));
    expect(downloadAttachment).toHaveBeenCalledWith('p', 'h1', 'IMG_0042.heic');
    expect(openFile).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('says which page of the paper manual a photo is, and who signed it, in the viewer', async () => {
    render(wrap(<FileGallery projectId="p" files={[file('a1', 'p3.jpg', 'image/jpeg', { kind: 'sim_page', simPageNumber: 3, signatoryName: 'Peter Mwangi', signatoryRole: 'Site agent' })]} />));
    await user().click(screen.getByRole('button', { name: /open photo p3\.jpg/i }));
    expect(await screen.findByText('Page 3 · signed by Peter Mwangi, Site agent')).toBeInTheDocument();
  });

  it('shows nothing for a record with no files', () => {
    const { container } = render(wrap(<FileGallery projectId="p" files={[]} />));
    expect(container).toBeEmptyDOMElement();
  });
});

const LINKS = { thumbUrl: 'https://store.test/t', mediumUrl: 'https://store.test/m', largeUrl: 'https://store.test/l', width: 2000, height: 1500, placeholder: null };

describe('a photo that has its smaller sizes', () => {
  it('shows in the viewer at once, from the medium size, without asking the API for a link, and fetches the large size only when zoomed', async () => {
    render(wrap(<ImageViewer projectId="p" items={[{ id: 'a1', name: 'wall.jpg', links: LINKS }]} index={0} onIndexChange={() => {}} onClose={() => {}} />));
    const image = await screen.findByRole('img', { name: 'wall.jpg' });
    expect(image).toHaveAttribute('src', 'https://store.test/m');
    expect(image).toHaveAttribute('width', '2000');
    expect(image.style.backgroundImage).toContain('https://store.test/t');
    expect(apiMock).not.toHaveBeenCalled();
    await user().click(screen.getByRole('button', { name: /zoom in/i }));
    expect(await screen.findByRole('img', { name: 'wall.jpg' })).toHaveAttribute('src', 'https://store.test/l');
  });

  it('falls back to a fresh full-size link once when a stored link has expired', async () => {
    render(wrap(<ImageViewer projectId="p" items={[{ id: 'a1', name: 'wall.jpg', links: LINKS }]} index={0} onIndexChange={() => {}} onClose={() => {}} />));
    fireEvent.error(await screen.findByRole('img', { name: 'wall.jpg' }));
    expect(await screen.findByRole('img', { name: 'wall.jpg' })).toHaveAttribute('src', expect.stringContaining('https://files.test/a1'));
  });

  it('shows in a grid as the thumbnail with no request to the API, and falls back to the full-size link if the thumbnail link has expired', async () => {
    render(wrap(<AttachmentImage projectId="p" attachmentId="a1" alt="Column C4" links={LINKS} />));
    const image = screen.getByRole('img', { name: 'Column C4' });
    expect(image).toHaveAttribute('src', 'https://store.test/t');
    expect(image).toHaveAttribute('loading', 'lazy');
    expect(apiMock).not.toHaveBeenCalled();
    fireEvent.error(image);
    expect(await screen.findByRole('img', { name: 'Column C4' })).toHaveAttribute('src', expect.stringContaining('https://files.test/a1'));
  });

  it('uses the medium size for a photo shown large', () => {
    render(wrap(<AttachmentImage projectId="p" attachmentId="a1" alt="Column C4" links={LINKS} size="medium" />));
    expect(screen.getByRole('img', { name: 'Column C4' })).toHaveAttribute('src', 'https://store.test/m');
  });

  it('is shown the old way, at full size, when the sizes are not there yet', async () => {
    render(wrap(<AttachmentImage projectId="p" attachmentId="a1" alt="Column C4" links={{}} />));
    expect(await screen.findByRole('img', { name: 'Column C4' })).toHaveAttribute('src', expect.stringContaining('https://files.test/a1'));
  });

  it('is handed to the viewer by the gallery, with its links', async () => {
    const file = { id: 'a1', originalFilename: 'wall.jpg', mimeType: 'image/jpeg', sizeBytes: 100, kind: 'evidence', ...LINKS } as unknown as ApiAttachment;
    const { container } = render(wrap(<FileGallery projectId="p" files={[file]} />));
    expect(container.querySelector('img')).toHaveAttribute('src', 'https://store.test/t');
    await user().click(screen.getByRole('button', { name: /open photo wall\.jpg/i }));
    const shown = await screen.findAllByRole('img', { name: 'wall.jpg' });
    expect(shown.some((image) => image.getAttribute('src') === 'https://store.test/m')).toBe(true);
    expect(apiMock).not.toHaveBeenCalled();
  });
});

describe('the photo viewer: tagline and details', () => {
  const T = 'https://t.test/';
  const withLinks = (id: string, extra: Partial<ViewerItem> = {}): ViewerItem => ({
    id,
    name: `${id}.jpg`,
    links: { thumbUrl: `${T}${id}`, mediumUrl: `${T}${id}-m`, largeUrl: `${T}${id}-l`, width: 4000, height: 3000 },
    takenAt: '2026-11-14T10:32:00Z',
    sizeBytes: 1_200_000,
    ...extra,
  });

  function Many({ items }: { items: ViewerItem[] }) {
    const [index, setIndex] = useState(0);
    return <ImageViewer projectId="p" items={items} index={index} onIndexChange={setIndex} onClose={() => {}} />;
  }

  it('shows the typed tagline, and the size, dimensions and date on the details line', () => {
    render(wrap(<Many items={[withLinks('a', { caption: 'Honeycombing at column C4', context: 'Observation OBS-0012' })]} />));
    expect(screen.getByTestId('viewer-tagline')).toHaveTextContent('Honeycombing at column C4');
    expect(screen.getByText(/4000 × 3000/)).toBeInTheDocument();
    expect(screen.getByText(/1\.2 MB/)).toBeInTheDocument();
  });

  it('falls back to the record line when no tagline was written', () => {
    render(wrap(<Many items={[withLinks('a', { context: 'Observation OBS-0012 · Block A' })]} />));
    expect(screen.getByTestId('viewer-tagline')).toHaveTextContent('Observation OBS-0012 · Block A');
  });

  it('shows a strip of the record\'s photos and jumps to the one chosen', async () => {
    render(wrap(<Many items={[withLinks('a'), withLinks('b'), withLinks('c')]} />));
    await user().click(screen.getByRole('button', { name: 'Show photo 3' }));
    expect(screen.getByText('3 of 3')).toBeInTheDocument();
  });

  it('steps to the next photo with a swipe left', () => {
    render(wrap(<Many items={[withLinks('a'), withLinks('b')]} />));
    const stage = screen.getByRole('img', { name: 'a.jpg' }).parentElement!;
    fireEvent.touchStart(stage, { touches: [{ clientX: 300 }] });
    fireEvent.touchEnd(stage, { changedTouches: [{ clientX: 100 }] });
    expect(screen.getByText('2 of 2')).toBeInTheDocument();
  });
});

describe('the photo viewer: preloading', () => {
  it('quietly fetches the next and previous photo while one is shown', async () => {
    const { resetPreloaded } = await import('@/lib/preload');
    resetPreloaded();
    const made: string[] = [];
    vi.stubGlobal('Image', class { decoding = ''; set src(value: string) { made.push(value); } });
    const item = (id: string): ViewerItem => ({ id, name: `${id}.jpg`, links: { thumbUrl: `t/${id}`, mediumUrl: `m/${id}`, largeUrl: `l/${id}` } });
    function Three() {
      const [index, setIndex] = useState(0);
      return <ImageViewer projectId="p" items={[item('a'), item('b'), item('c')]} index={index} onIndexChange={setIndex} onClose={() => {}} />;
    }
    render(wrap(<Three />));
    expect(made).toEqual(expect.arrayContaining(['m/b', 'm/c']));
    vi.unstubAllGlobals();
  });
});
