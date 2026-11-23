/**
 * lib/api.ts
 *
 * The only place that talks to the PCPC API.
 *
 *  - Same origin: `/api/v1/*` is proxied to the backend by next.config.ts, so the backend's
 *    HttpOnly cookies are first-party. No token ever touches JavaScript or localStorage.
 *  - Every write sends `x-csrf-protection: 1`, which the backend requires.
 *  - A 401 triggers ONE silent session refresh (shared by parallel calls), then a retry.
 *    If the refresh fails the session is over and the registered handler signs the user out.
 *  - Every failure becomes a typed `ApiError`.
 */

import type { ApiErrorDetail } from '@/types/api';

export const API_BASE = '/api/v1';
const TIMEOUT_MS = 30_000;
const CSRF_HEADER = 'x-csrf-protection';
const WRITE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/**
 * The "who am I?" probe. A 401 here only means nobody is signed in, so it must never raise the
 * "session lost" alarm (that alarm clears cached data and would orphan the probe itself).
 */
const SESSION_PROBE_PATHS = new Set(['/auth/me']);

/** Auth endpoints where a 401 means "wrong credentials or token", not "session expired". */
const NO_REFRESH_PATHS = new Set(['/auth/login', '/auth/refresh', '/auth/logout', '/auth/accept-invite', '/auth/reset-password']);

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: ApiErrorDetail[];
  readonly requestId: string | undefined;

  constructor(init: { status: number; code: string; message: string; details?: ApiErrorDetail[]; requestId?: string }) {
    super(init.message);
    this.name = 'ApiError';
    this.status = init.status;
    this.code = init.code;
    this.details = init.details ?? [];
    this.requestId = init.requestId;
    Object.setPrototypeOf(this, new.target.prototype);
  }

  /** No response arrived: offline, DNS, or timeout. */
  get isNetworkError(): boolean {
    return this.status === 0;
  }

  /** Field-level problems keyed by field name, ready to show under inputs. */
  get fieldErrors(): Record<string, string> {
    const out: Record<string, string> = {};
    for (const detail of this.details) {
      if (detail.field && detail.message && !(detail.field in out)) out[detail.field] = detail.message;
    }
    return out;
  }
}

export function isApiError(error: unknown): error is ApiError {
  return error instanceof ApiError;
}

/* -------------------------------------------------------------------------- */
/* Session handling                                                           */
/* -------------------------------------------------------------------------- */

let sessionLostHandler: (() => void) | null = null;
let refreshInFlight: Promise<boolean> | null = null;

/** Called when the session cannot be recovered (refresh failed). The session provider sets this. */
export function setSessionLostHandler(handler: (() => void) | null): void {
  sessionLostHandler = handler;
}

/** Asks the backend for fresh cookies. One request is shared by every caller that needs it. */
function refreshSession(): Promise<boolean> {
  refreshInFlight ??= fetch(`${API_BASE}/auth/refresh`, {
    method: 'POST',
    headers: { [CSRF_HEADER]: '1', accept: 'application/json' },
    credentials: 'same-origin',
  })
    .then((response) => response.ok)
    .catch(() => false)
    .finally(() => {
      refreshInFlight = null;
    });
  return refreshInFlight;
}

/* -------------------------------------------------------------------------- */
/* Requests                                                                   */
/* -------------------------------------------------------------------------- */

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  query?: Record<string, string | number | boolean | undefined>;
  signal?: AbortSignal;
  /** Safe-retry key for writes that may be repeated on a bad connection. */
  idempotencyKey?: string;
  /** Extra headers (the pass that lets a person act through an email link). */
  headers?: Record<string, string>;
}

function buildUrl(path: string, query?: RequestOptions['query']): string {
  const url = `${API_BASE}${path}`;
  if (!query) return url;
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined) params.set(key, String(value));
  }
  const text = params.toString();
  return text ? `${url}?${text}` : url;
}

async function send(path: string, options: RequestOptions): Promise<Response> {
  const method = options.method ?? 'GET';
  const headers: Record<string, string> = { accept: 'application/json' };
  if (WRITE_METHODS.has(method)) headers[CSRF_HEADER] = '1';
  if (options.idempotencyKey) headers['idempotency-key'] = options.idempotencyKey;
  if (options.body !== undefined) headers['content-type'] = 'application/json';
  Object.assign(headers, options.headers);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  options.signal?.addEventListener('abort', () => controller.abort(), { once: true });

  try {
    return await fetch(buildUrl(path, options.query), {
      method,
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      credentials: 'same-origin',
      signal: controller.signal,
    });
  } catch {
    throw new ApiError({
      status: 0,
      code: controller.signal.aborted && !options.signal?.aborted ? 'TIMEOUT' : 'NETWORK_ERROR',
      message: 'Cannot reach the server. Check your connection and try again.',
    });
  } finally {
    clearTimeout(timer);
  }
}

async function readBody(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

function toApiError(status: number, body: unknown): ApiError {
  const envelope = (body ?? {}) as { error?: { code?: string; message?: string; details?: ApiErrorDetail[] }; requestId?: string };
  return new ApiError({
    status,
    code: envelope.error?.code ?? 'UNKNOWN_ERROR',
    message: envelope.error?.message ?? 'Something went wrong. Please try again.',
    details: envelope.error?.details,
    requestId: envelope.requestId,
  });
}

/** Calls the API and returns the `data` field of the success envelope. */
export async function api<T>(path: string, options: RequestOptions = {}): Promise<T> {
  return (await apiEnvelope<T>(path, options)).data;
}

/** Fetches a file (a PDF) with the signed-in session. Returns the bytes and the name the server gave it. */
export async function apiBlob(path: string, options: RequestOptions = {}): Promise<{ blob: Blob; filename: string | null }> {
  let response = await send(path, options);
  if (response.status === 401) {
    if (await refreshSession()) response = await send(path, options);
    else sessionLostHandler?.();
  }
  if (!response.ok) throw toApiError(response.status, await readBody(response));
  const named = /filename="?([^";]+)"?/i.exec(response.headers.get('content-disposition') ?? '');
  return { blob: await response.blob(), filename: named?.[1] ?? null };
}

/** The same, with the `meta` too: for lists that say how many there are in all. */
export async function apiEnvelope<T>(path: string, options: RequestOptions = {}): Promise<{ data: T; meta: Record<string, unknown> }> {
  let response = await send(path, options);

  if (response.status === 401 && !NO_REFRESH_PATHS.has(path)) {
    if (await refreshSession()) {
      response = await send(path, options);
    } else if (!SESSION_PROBE_PATHS.has(path)) {
      sessionLostHandler?.();
    }
  }

  const body = await readBody(response);
  if (!response.ok) throw toApiError(response.status, body);
  const envelope = body as { data: T; meta?: Record<string, unknown> };
  return { data: envelope.data, meta: envelope.meta ?? {} };
}
