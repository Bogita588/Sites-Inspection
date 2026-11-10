import { describe, expect, it } from 'vitest';

import { ApiError } from '@/lib/api';
import { errorMessage } from '@/lib/errors';
import { describeSize, MAX_UPLOAD_BYTES, photoProblem } from '@/lib/image';

const apiError = (status: number, message = 'Server said so', code = 'X', details: { field?: string; message?: string }[] = []) => new ApiError({ status, code, message, details });
const file = (type: string, size = 1000) => new File([new Uint8Array(Math.min(size, 10))], 'p', { type });

describe('errorMessage', () => {
  it('says what to do when there is no connection', () => expect(errorMessage(apiError(0))).toMatch(/No connection/));
  it('explains a permission refusal', () => expect(errorMessage(apiError(403))).toBe('You do not have permission to do that.'));
  it('passes on a clear conflict message', () => expect(errorMessage(apiError(409, 'Someone else changed this'))).toBe('Someone else changed this'));
  it('names the field that failed validation', () => expect(errorMessage(apiError(400, 'bad', 'VALIDATION_ERROR', [{ field: 'dueDate', message: 'Invalid date' }]))).toBe('dueDate: Invalid date'));
  it('hides server failures behind a safe sentence', () => expect(errorMessage(apiError(500, 'stack trace here'))).toBe('Something went wrong. Please try again.'));
  it('copes with things that are not API errors', () => expect(errorMessage(new Error('boom'))).toBe('Something went wrong. Please try again.'));
});

describe('photos', () => {
  it('accepts the common phone formats', () => {
    for (const type of ['image/jpeg', 'image/png', 'image/webp', 'image/heic']) expect(photoProblem(file(type))).toBeNull();
  });
  it('refuses other files with a plain reason', () => expect(photoProblem(file('application/pdf'))).toMatch(/JPEG, PNG, WebP or HEIC/));
  it('refuses photos over the limit and says how big they were', () => {
    const big = file('image/jpeg');
    Object.defineProperty(big, 'size', { value: MAX_UPLOAD_BYTES + 1 });
    expect(photoProblem(big)).toMatch(/limit is 25 MB/);
  });
  it('describes sizes for people', () => {
    expect(describeSize(300)).toBe('1 KB');
    expect(describeSize(250_000)).toBe('250 KB');
    expect(describeSize(3_400_000)).toBe('3.4 MB');
  });
});
