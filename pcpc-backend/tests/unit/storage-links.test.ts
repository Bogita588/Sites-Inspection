import { afterEach, describe, expect, it, vi } from 'vitest';
import { createS3Storage } from '../../src/infrastructure/storage/s3-storage.js';

// Signing happens on this machine, so no network or real bucket is needed.
const storage = createS3Storage({
  bucket: 'pcpc-files',
  region: 'eu2',
  endpoint: 'https://eu2.contabostorage.com',
  accessKeyId: 'ACCESSKEY',
  secretAccessKey: 'SECRETKEY',
});

describe('signed storage links (as needed by S3-compatible providers such as Contabo)', () => {
  it('carry no checksum parameters, which some providers reject (the SDK would sign the checksum of an empty body)', async () => {
    const upload = new URL(await storage.createUploadUrl({ key: 'projects/p/a.pdf', contentType: 'application/pdf', expiresInSeconds: 600 }));
    const download = new URL(await storage.createDownloadUrl({ key: 'projects/p/a.pdf', filename: 'a.pdf', expiresInSeconds: 300 }));
    for (const url of [upload, download]) {
      expect([...url.searchParams.keys()].filter((key) => /checksum/i.test(key))).toEqual([]);
    }
  });

  it('use path-style addresses (endpoint/bucket/key), because Contabo does not support bucket sub-domains', async () => {
    const url = new URL(await storage.createUploadUrl({ key: 'projects/p/a.pdf', contentType: 'application/pdf', expiresInSeconds: 600 }));
    expect(url.host).toBe('eu2.contabostorage.com');
    expect(url.pathname).toBe('/pcpc-files/projects/p/a.pdf');
  });

  it('expire when asked to', async () => {
    const upload = new URL(await storage.createUploadUrl({ key: 'k', contentType: 'text/plain', expiresInSeconds: 600 }));
    const download = new URL(await storage.createDownloadUrl({ key: 'k', filename: 'k.txt', expiresInSeconds: 300 }));
    expect(upload.searchParams.get('X-Amz-Expires')).toBe('600');
    expect(download.searchParams.get('X-Amz-Expires')).toBe('300');
  });

  it('make browsers save downloads under the original file name, safely encoded', async () => {
    const url = new URL(await storage.createDownloadUrl({ key: 'k', filename: 'Plan \u00e9t\u00e9 "final".pdf', expiresInSeconds: 300 }));
    const disposition = url.searchParams.get('response-content-disposition') ?? '';
    expect(disposition.startsWith('attachment;')).toBe(true);
    expect(disposition).not.toContain('"final"'); // quotes cannot break out of the header
    expect(disposition).toContain("filename*=UTF-8''");
  });
});

describe('links for showing a photo', () => {
  afterEach(() => vi.useRealTimers());
  const view = async () => storage.createViewUrl({ key: 'projects/p/a.jpg.thumb.webp', windowSeconds: 3600 });

  it('are the same address for the whole window (so the browser keeps the photo), and a new one in the next', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-17T09:05:00Z'));
    const first = await view();
    vi.setSystemTime(new Date('2026-11-17T09:55:00Z'));
    expect(await view()).toBe(first);
    vi.setSystemTime(new Date('2026-11-17T10:05:00Z'));
    expect(await view()).not.toBe(first);
  });

  it('still have at least a window of life left when handed out, are path-style and carry no checksum', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-17T09:59:59Z'));
    const url = new URL(await view());
    expect(url.pathname).toBe('/pcpc-files/projects/p/a.jpg.thumb.webp');
    expect([...url.searchParams.keys()].filter((key) => /checksum/i.test(key))).toEqual([]);
    const signedAt = url.searchParams.get('X-Amz-Date');
    expect(signedAt).toBe('20261117T090000Z');
    expect(Number(url.searchParams.get('X-Amz-Expires'))).toBe(7200);
  });
});
