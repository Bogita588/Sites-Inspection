import { describe, expect, it } from 'vitest';

import { getCaption, setCaption } from '@/lib/photo-caption';
import { newLine, type LineRules } from '@/lib/sim-lines';
import { createMemoryStore, fromStored, toStoredFiles, toStoredMeta } from '@/lib/sim-lines-store';

const rules: LineRules = { allowed: ['observation', 'instruction', 'suggestion'], defaultDisciplineId: '', onBehalf: false };
const png = (name: string) => new File(['x'], name, { type: 'image/png' });

describe('keeping unsaved lines', () => {
  it('gives a line back as it was written, with its photos and sketches and their taglines', () => {
    const photo = png('p.png');
    const sketch = png('s.png');
    setCaption(photo, 'East face');
    const line = { ...newLine(rules), kind: 'instruction' as const, instructionType: 'design_change' as const, text: 'Revise', deadline: '2026-12-01', photos: [photo], sketches: [sketch] };
    const back = fromStored({ meta: toStoredMeta(line, 0), files: toStoredFiles(line) });
    expect(back).toMatchObject({ id: line.id, kind: 'instruction', instructionType: 'design_change', text: 'Revise', deadline: '2026-12-01' });
    expect(back.photos).toHaveLength(1);
    expect(back.sketches).toHaveLength(1);
    expect(getCaption(back.photos[0]!)).toBe('East face');
    expect(back).not.toHaveProperty('order');
  });

  it('lists a page\'s lines in the order they were written, and keeps pages apart', async () => {
    const store = createMemoryStore();
    const [first, second] = [{ ...newLine(rules), text: 'first' }, { ...newLine(rules), text: 'second' }];
    await store.putMeta('u1:v1', toStoredMeta(second, 1));
    await store.putMeta('u1:v1', toStoredMeta(first, 0));
    await store.putMeta('u1:v2', toStoredMeta({ ...newLine(rules), text: 'elsewhere' }, 0));
    expect((await store.list('u1:v1')).map((entry) => entry.meta.text)).toEqual(['first', 'second']);
    expect(await store.list('u2:v1')).toEqual([]);
  });

  it('writes the files apart from the text, and forgets a line that is removed', async () => {
    const store = createMemoryStore();
    const line = { ...newLine(rules), text: 'x y z', photos: [png('p.png')] };
    await store.putMeta('k', toStoredMeta(line, 0));
    await store.putFiles('k', line.id, toStoredFiles(line));
    expect((await store.list('k'))[0]!.files).toHaveLength(1);
    await store.remove('k', line.id);
    expect(await store.list('k')).toEqual([]);
  });

  it('says it does not survive a reload', () => {
    expect(createMemoryStore().persistent).toBe(false);
  });
});
