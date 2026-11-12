import { describe, expect, it } from 'vitest';

import { MAX_VIDEO_BYTES, evidenceProblem, isVideo } from '@/lib/files';
import { MAX_UPLOAD_BYTES } from '@/lib/image';
import { SIM_STATE_LABEL, VISIBILITY_LABEL, VISIBILITY_SHORT, VISIBILITY_TONE, VISIT_STATUS_LABEL } from '@/lib/format';

const file = (type: string, size = 1000, name = 'f') => Object.defineProperty(new File(['x'], name, { type }), 'size', { value: size });

describe('what can be attached as evidence', () => {
  it('accepts photos, the phone video formats and PDFs', () => {
    for (const type of ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'video/mp4', 'video/quicktime', 'video/webm', 'application/pdf']) {
      expect(evidenceProblem(file(type)), type).toBeNull();
    }
  });

  it('refuses everything else, and says what to use instead', () => {
    for (const type of ['application/msword', 'text/plain', 'application/zip', 'video/x-msvideo', '']) {
      expect(evidenceProblem(file(type)), type).toMatch(/photo, a video \(mp4, mov or webm\) or a pdf/i);
    }
  });

  it('allows a video up to 100 MB but a photo or PDF only up to 25 MB, as the server does', () => {
    expect(evidenceProblem(file('video/mp4', MAX_VIDEO_BYTES))).toBeNull();
    expect(evidenceProblem(file('video/mp4', MAX_VIDEO_BYTES + 1))).toMatch(/100 MB/);
    expect(evidenceProblem(file('image/jpeg', MAX_UPLOAD_BYTES))).toBeNull();
    expect(evidenceProblem(file('image/jpeg', MAX_UPLOAD_BYTES + 1))).toMatch(/25 MB/);
    expect(evidenceProblem(file('application/pdf', MAX_UPLOAD_BYTES + 1))).toMatch(/25 MB/);
    expect(MAX_VIDEO_BYTES).toBeGreaterThan(MAX_UPLOAD_BYTES);
  });

  it('knows which files are videos', () => {
    expect(isVideo(file('video/webm'))).toBe(true);
    expect(isVideo(file('image/png'))).toBe(false);
  });
});

describe('the words for audiences and pages', () => {
  const AUDIENCES = ['internal', 'contractor', 'client', 'all_parties'].sort();

  it('cover every audience the server knows, in the long label, the short chip and the tone', () => {
    for (const table of [VISIBILITY_LABEL, VISIBILITY_SHORT, VISIBILITY_TONE]) expect(Object.keys(table).sort()).toEqual(AUDIENCES);
  });

  it('call "all parties" what it is, and never suggest the client-only audience reaches the contractor', () => {
    expect(VISIBILITY_LABEL.all_parties).toMatch(/contractor and client/i);
    expect(VISIBILITY_SHORT.all_parties).toBe('All parties');
    expect(VISIBILITY_LABEL.client).toMatch(/not the contractor/i);
  });

  it('call an inspection open or closed: the old request and approval words read as one or the other', () => {
    expect(VISIT_STATUS_LABEL.open).toBe('Open');
    expect(VISIT_STATUS_LABEL.closed).toBe('Closed');
    for (const old of ['requested', 'approved'] as const) expect(SIM_STATE_LABEL[old], old).toBe('Open');
    for (const old of ['completed', 'rejected', 'cancelled'] as const) expect(SIM_STATE_LABEL[old], old).toBe('Closed');
  });
});
