/**
 * The only thing the app knows about file storage. Features never import an
 * S3 SDK. Any S3-compatible service (MinIO, AWS S3, Cloudflare R2) fits behind this.
 */
export interface StorageService {
  /** A short-lived URL the client PUTs the file bytes to. The client must send the same Content-Type. */
  createUploadUrl(input: { key: string; contentType: string; expiresInSeconds: number }): Promise<string>;
  /** A short-lived URL the client downloads from. */
  createDownloadUrl(input: { key: string; filename: string; expiresInSeconds: number }): Promise<string>;
  /** Null when the object does not exist. */
  statObject(key: string): Promise<{ sizeBytes: number } | null>;
  deleteObject(key: string): Promise<void>;
}
