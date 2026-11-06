import type { Response } from 'express';

export interface SuccessEnvelope<T> { success: true; data: T; meta: Record<string, unknown> }
export interface ErrorEnvelope { success: false; error: { code: string; message: string; details: unknown[] }; requestId: string }

export function successEnvelope<T>(data: T, meta: Record<string, unknown> = {}): SuccessEnvelope<T> {
  return { success: true, data, meta };
}

export function errorEnvelope(code: string, message: string, requestId: string, details: unknown[] = []): ErrorEnvelope {
  return { success: false, error: { code, message, details }, requestId };
}

export function sendSuccess<T>(response: Response, data: T, status = 200, meta: Record<string, unknown> = {}): void {
  response.status(status).json(successEnvelope(data, meta));
}
