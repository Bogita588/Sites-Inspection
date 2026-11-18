/**
 * The only thing the app knows about file storage. Features never import an
 * S3 SDK. Any S3-compatible service (MinIO, AWS S3, Cloudflare R2) fits behind this.
 */
import type { Readable } from 'node:stream';

export interface StorageService {
  /** A short-lived URL the client PUTs the file bytes to. The client must send the same Content-Type. */
  createUploadUrl(input: { key: string; contentType: string; expiresInSeconds: number }): Promise<string>;
  /** A short-lived URL the client downloads from. */
  createDownloadUrl(input: { key: string; filename: string; expiresInSeconds: number }): Promise<string>;
  /**
   * A link a browser can show in an <img>. The same object gets the SAME link for the whole of a window (the signing time is rounded
   * down to it), so the browser can keep the photo in its cache instead of fetching it again under a new link every time.
   */
  createViewUrl(input: { key: string; windowSeconds: number }): Promise<string>;
  /** The whole object, for the image processor. Throws when it does not exist. */
  getObject(key: string): Promise<Buffer>;
  /** The object as a stream, for sending through the API (the Download button). Null when it does not exist. */
  openObject(key: string): Promise<{ stream: Readable; sizeBytes: number } | null>;
  /** Stores bytes the server made itself (the smaller sizes of a photo). */
  putObject(input: { key: string; body: Buffer; contentType: string }): Promise<void>;
  /** Null when the object does not exist. */
  statObject(key: string): Promise<{ sizeBytes: number } | null>;
  deleteObject(key: string): Promise<void>;
}
