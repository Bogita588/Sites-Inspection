import { describe, expect, it } from 'vitest';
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
