// Test-only in-memory storage. The real S3 adapter is exercised separately.
import { Readable } from 'node:stream';
import type { StorageService } from '../../src/infrastructure/storage/index.js';

export interface FakeStorage extends StorageService {
  /** Pretend the client PUT a file of this size to the upload URL. Give the bytes when the test needs them read back (a real photo). */
  simulateUpload(key: string, sizeBytes: number, body?: Buffer): void;
  has(key: string): boolean;
  /** The bytes stored under a key (only for objects put with bytes). */
  bytes(key: string): Buffer | undefined;
  keys(): string[];
}

export function createFakeStorage(): FakeStorage {
  const objects = new Map<string, number>();
  const bodies = new Map<string, Buffer>();
  return {
    createUploadUrl: ({ key, contentType }) => Promise.resolve(`https://storage.test/upload/${key}?type=${encodeURIComponent(contentType)}`),
    createDownloadUrl: ({ key, filename }) => Promise.resolve(`https://storage.test/download/${key}?name=${encodeURIComponent(filename)}`),
    createViewUrl: ({ key, windowSeconds }) => Promise.resolve(`https://storage.test/view/${key}?w=${Math.floor(Date.now() / (windowSeconds * 1000))}`),
    getObject: (key) => {
      const body = bodies.get(key);
      return body ? Promise.resolve(body) : Promise.reject(new Error(`No bytes stored under ${key}`));
    },
    openObject: (key) => {
      if (!objects.has(key)) return Promise.resolve(null);
      const body = bodies.get(key) ?? Buffer.alloc(objects.get(key) ?? 0);
      return Promise.resolve({ stream: Readable.from([body]), sizeBytes: body.length });
    },
    putObject: ({ key, body }) => {
      objects.set(key, body.length);
      bodies.set(key, body);
      return Promise.resolve();
    },
    statObject: (key) => Promise.resolve(objects.has(key) ? { sizeBytes: objects.get(key) ?? 0 } : null),
    deleteObject: (key) => {
      objects.delete(key);
      bodies.delete(key);
      return Promise.resolve();
    },
    simulateUpload: (key, sizeBytes, body) => {
      objects.set(key, body ? body.length : sizeBytes);
      if (body) bodies.set(key, body);
    },
    has: (key) => objects.has(key),
    bytes: (key) => bodies.get(key),
    keys: () => [...objects.keys()],
  };
}
