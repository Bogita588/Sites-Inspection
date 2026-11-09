export type BeginResult =
  | { status: 'new' }
  | { status: 'replay'; responseStatus: number; responseBody: unknown }
  | { status: 'in_progress' };

export interface IdempotencyRecord {
  id: string;
  key: string;
  userId: string;
  requestHash: string;
  responseStatus: number | null;
  responseBody: unknown;
  createdAt: Date;
  expiresAt: Date;
}
