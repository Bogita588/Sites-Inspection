// Test-only in-memory storage. The real S3 adapter is exercised separately.
import type { StorageService } from '../../src/infrastructure/storage/index.js';

export interface FakeStorage extends StorageService {
  /** Pretend the client PUT a file of this size to the upload URL. */
  simulateUpload(key: string, sizeBytes: number): void;
  has(key: string): boolean;
}

export function createFakeStorage(): FakeStorage {
  const objects = new Map<string, number>();
  return {
    createUploadUrl: ({ key, contentType }) => Promise.resolve(`https://storage.test/upload/${key}?type=${encodeURIComponent(contentType)}`),
    createDownloadUrl: ({ key, filename }) => Promise.resolve(`https://storage.test/download/${key}?name=${encodeURIComponent(filename)}`),
    statObject: (key) => Promise.resolve(objects.has(key) ? { sizeBytes: objects.get(key) ?? 0 } : null),
    deleteObject: (key) => {
      objects.delete(key);
      return Promise.resolve();
    },
    simulateUpload: (key, sizeBytes) => {
      objects.set(key, sizeBytes);
    },
    has: (key) => objects.has(key),
  };
}
