import { describe, expect, it } from 'vitest';
import { errorEnvelope, successEnvelope } from '../../src/shared/utils/api-response.js';

describe('API envelope helpers', () => {
  it('builds the success envelope', () => expect(successEnvelope({ ok: true })).toEqual({ success: true, data: { ok: true }, meta: {} }));
  it('builds the error envelope', () => expect(errorEnvelope('BAD', 'Bad input', 'request-1', [{ field: 'x' }])).toEqual({ success: false, error: { code: 'BAD', message: 'Bad input', details: [{ field: 'x' }] }, requestId: 'request-1' }));
});
