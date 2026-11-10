import { describe, expect, it } from 'vitest';

import { fileProblem } from '@/lib/files';
import { MAX_UPLOAD_BYTES } from '@/lib/image';

const file = (type: string, name = 'f', size?: number) => {
  const f = new File(['x'], name, { type });
  if (size !== undefined) Object.defineProperty(f, 'size', { value: size });
  return f;
};

describe('fileProblem (documents)', () => {
  it('accepts what the backend accepts', () => {
    for (const type of [
      'application/pdf', 'application/msword', 'text/plain', 'image/jpeg', 'image/png',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'application/vnd.ms-excel',
    ]) expect(fileProblem(file(type)), type).toBeNull();
  });

  it('refuses a CAD drawing and tells the person what to do instead', () => {
    expect(fileProblem(file('application/acad', 'plan.dwg'))).toMatch(/export it to PDF/i);
    expect(fileProblem(file('', 'plan.dwg'))).toMatch(/PDF/);
  });

  it('refuses archives and executables', () => {
    expect(fileProblem(file('application/zip', 'a.zip'))).not.toBeNull();
    expect(fileProblem(file('application/x-msdownload', 'a.exe'))).not.toBeNull();
  });

  it('refuses a file over the limit and says how big it was', () => {
    expect(fileProblem(file('application/pdf', 'big.pdf', MAX_UPLOAD_BYTES + 1))).toMatch(/limit is 25 MB/);
  });
});
