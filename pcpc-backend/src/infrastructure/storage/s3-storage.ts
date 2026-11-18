import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import type { Readable } from 'node:stream';
import type { StorageService } from './storage.types.js';

export interface S3Config {
  bucket: string;
  region: string;
  endpoint?: string | undefined;
  accessKeyId?: string | undefined;
  secretAccessKey?: string | undefined;
}

function contentDisposition(filename: string): string {
  const ascii = filename.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_');
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(filename)}`;
}

export function createS3Storage(config: S3Config): StorageService {
  const client = new S3Client({
    region: config.region,
    ...(config.endpoint ? { endpoint: config.endpoint, forcePathStyle: true } : {}),
    ...(config.accessKeyId && config.secretAccessKey
      ? { credentials: { accessKeyId: config.accessKeyId, secretAccessKey: config.secretAccessKey } }
      : {}),
    // Upload links are signed on the server and used later by a browser, which sends no checksum.
    // By default the SDK adds one to the link (computed for an EMPTY body) and asks for checksum
    // validation on downloads. Some S3-compatible providers reject that, so only use checksums
    // when a request actually requires one.
    requestChecksumCalculation: 'WHEN_REQUIRED',
    responseChecksumValidation: 'WHEN_REQUIRED',
  });

  return {
    createUploadUrl: ({ key, contentType, expiresInSeconds }) =>
      getSignedUrl(client, new PutObjectCommand({ Bucket: config.bucket, Key: key, ContentType: contentType }), {
        expiresIn: expiresInSeconds,
      }),

    createDownloadUrl: ({ key, filename, expiresInSeconds }) =>
      getSignedUrl(
        client,
        new GetObjectCommand({ Bucket: config.bucket, Key: key, ResponseContentDisposition: contentDisposition(filename) }),
        { expiresIn: expiresInSeconds },
      ),

    createViewUrl: ({ key, windowSeconds }) =>
      getSignedUrl(client, new GetObjectCommand({ Bucket: config.bucket, Key: key }), {
        // Signed at the start of the current window, valid for two windows: the link is the same for the whole window, and always has at
        // least one window left when it is handed out.
        signingDate: new Date(Math.floor(Date.now() / (windowSeconds * 1000)) * windowSeconds * 1000),
        expiresIn: windowSeconds * 2,
      }),

    async getObject(key) {
      const result = await client.send(new GetObjectCommand({ Bucket: config.bucket, Key: key }));
      if (!result.Body) throw new Error(`Object ${key} has no body`);
      return Buffer.from(await result.Body.transformToByteArray());
    },

    async openObject(key) {
      try {
        const result = await client.send(new GetObjectCommand({ Bucket: config.bucket, Key: key }));
        if (!result.Body) return null;
        return { stream: result.Body as Readable, sizeBytes: result.ContentLength ?? 0 };
      } catch (error) {
        const status = (error as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode;
        if (status === 404 || (error as { name?: string }).name === 'NoSuchKey') return null;
        throw error;
      }
    },

    async putObject({ key, body, contentType }) {
      // The key of a smaller size never changes what it holds, so browsers may keep it.
      await client.send(new PutObjectCommand({ Bucket: config.bucket, Key: key, Body: body, ContentType: contentType, CacheControl: 'private, max-age=31536000, immutable' }));
    },

    async statObject(key) {
      try {
        const head = await client.send(new HeadObjectCommand({ Bucket: config.bucket, Key: key }));
        return { sizeBytes: head.ContentLength ?? 0 };
      } catch (error) {
        const status = (error as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode;
        if (status === 404 || (error as { name?: string }).name === 'NotFound') return null;
        throw error;
      }
    },

    async deleteObject(key) {
      await client.send(new DeleteObjectCommand({ Bucket: config.bucket, Key: key }));
    },
  };
}
