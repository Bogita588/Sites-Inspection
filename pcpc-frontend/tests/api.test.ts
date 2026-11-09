import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError, api, setSessionLostHandler } from '@/lib/api';

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const ok = (data: unknown) => json({ success: true, data, meta: {} });
const fail = (status: number, code: string, message: string, extra: object = {}) =>
  json({ success: false, error: { code, message, details: [], ...extra }, requestId: 'req-1' }, status);

const fetchMock = vi.fn();

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
  setSessionLostHandler(null);
});
afterEach(() => vi.unstubAllGlobals());

describe('api client', () => {
  it('returns the data field and sends cookies without the CSRF header on reads', async () => {
    fetchMock.mockResolvedValueOnce(ok([{ id: 'p1' }]));
    expect(await api('/projects')).toEqual([{ id: 'p1' }]);

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit & { headers: Record<string, string> }];
    expect(url).toBe('/api/v1/projects');
    expect(init.credentials).toBe('same-origin');
    expect(init.headers['x-csrf-protection']).toBeUndefined();
  });

  it('sends the CSRF header and a JSON body on writes', async () => {
    fetchMock.mockResolvedValueOnce(ok({ id: 'x' }));
    await api('/projects/p1/defects', { method: 'POST', body: { title: 'Crack' } });
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit & { headers: Record<string, string> }];
    expect(init.headers['x-csrf-protection']).toBe('1');
    expect(init.headers['content-type']).toBe('application/json');
    expect(init.body).toBe('{"title":"Crack"}');
  });

  it('adds only the query values that are set', async () => {
    fetchMock.mockResolvedValueOnce(ok([]));
    await api('/projects/p1/defects', { query: { status: 'open', limit: 20, category: undefined } });
    expect(fetchMock.mock.calls[0]?.[0]).toBe('/api/v1/projects/p1/defects?status=open&limit=20');
  });

  it('turns an error envelope into a typed ApiError', async () => {
    fetchMock.mockResolvedValueOnce(
      fail(400, 'VALIDATION_ERROR', 'Request validation failed', { details: [{ field: 'title', message: 'Too short' }] }),
    );
    const error = await api('/x', { method: 'POST', body: {} }).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(ApiError);
    const apiError = error as ApiError;
    expect(apiError).toMatchObject({ status: 400, code: 'VALIDATION_ERROR', requestId: 'req-1' });
    expect(apiError.fieldErrors).toEqual({ title: 'Too short' });
  });

  it('reports a lost connection as a network error', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    const error = (await api('/projects').catch((caught: unknown) => caught)) as ApiError;
    expect(error.isNetworkError).toBe(true);
    expect(error.code).toBe('NETWORK_ERROR');
  });

  it('refreshes once on a 401 and then retries the request', async () => {
    const lost = vi.fn();
    setSessionLostHandler(lost);
    fetchMock
      .mockResolvedValueOnce(fail(401, 'UNAUTHORIZED', 'Authentication is required'))
      .mockResolvedValueOnce(ok({ refreshed: true }))
      .mockResolvedValueOnce(ok([{ id: 'p1' }]));

    expect(await api('/projects')).toEqual([{ id: 'p1' }]);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(fetchMock.mock.calls[1]?.[0]).toBe('/api/v1/auth/refresh');
    expect(lost).not.toHaveBeenCalled();
  });

  it('ends the session when the refresh also fails', async () => {
    const lost = vi.fn();
    setSessionLostHandler(lost);
    fetchMock
      .mockResolvedValueOnce(fail(401, 'UNAUTHORIZED', 'Authentication is required'))
      .mockResolvedValueOnce(fail(401, 'UNAUTHORIZED', 'Session is invalid or has expired'));

    const error = (await api('/projects').catch((caught: unknown) => caught)) as ApiError;
    expect(error.status).toBe(401);
    expect(lost).toHaveBeenCalledTimes(1);
  });

  it('shares one refresh between requests that fail together', async () => {
    let refreshCalls = 0;
    fetchMock.mockImplementation((url: string) => {
      if (url === '/api/v1/auth/refresh') {
        refreshCalls += 1;
        return Promise.resolve(ok({}));
      }
      // First attempt of each path fails, the retry succeeds.
      const seen = (fetchMock.mock.calls as [string][]).filter(([u]) => u === url).length;
      return Promise.resolve(seen <= 1 ? fail(401, 'UNAUTHORIZED', 'Authentication is required') : ok({ url }));
    });

    const results = await Promise.all([api('/projects'), api('/auth/me')]);
    expect(results).toHaveLength(2);
    expect(refreshCalls).toBe(1);
  });

  it('does not try to refresh when the sign-in itself is refused', async () => {
    fetchMock.mockResolvedValueOnce(fail(401, 'UNAUTHORIZED', 'Invalid email or password'));
    const error = (await api('/auth/login', { method: 'POST', body: { email: 'a', password: 'b' } }).catch((caught: unknown) => caught)) as ApiError;
    expect(error.status).toBe(401);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe('api client: the sign-in probe', () => {
  it('treats a 401 on /auth/me as "signed out", not as a lost session', async () => {
    const lost = vi.fn();
    setSessionLostHandler(lost);
    fetchMock
      .mockResolvedValueOnce(fail(401, 'UNAUTHORIZED', 'Authentication is required'))
      .mockResolvedValueOnce(fail(401, 'UNAUTHORIZED', 'Session is invalid or has expired'));
    const error = (await api('/auth/me').catch((caught: unknown) => caught)) as ApiError;
    expect(error.status).toBe(401);
    expect(lost).not.toHaveBeenCalled();
  });
});
