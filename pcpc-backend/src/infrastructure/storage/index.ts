import { env } from '../../config/env.js';
import { createS3Storage } from './s3-storage.js';
import type { StorageService } from './storage.types.js';

export type { StorageService } from './storage.types.js';
export { createS3Storage } from './s3-storage.js';

let current: StorageService | null = null;

/** The configured storage. Created on first use so tests and scripts that never upload need no storage config. */
export function getStorage(): StorageService {
  current ??= createS3Storage({
    bucket: env.S3_BUCKET,
    region: env.S3_REGION,
    endpoint: env.S3_ENDPOINT,
    accessKeyId: env.S3_ACCESS_KEY_ID,
    secretAccessKey: env.S3_SECRET_ACCESS_KEY,
  });
  return current;
}

/** Test hook: swap in a fake. Pass null to go back to the real storage. */
export function overrideStorage(storage: StorageService | null): void {
  current = storage;
}
