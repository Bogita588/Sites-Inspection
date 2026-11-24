'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

import { errorMessage } from '@/lib/errors';
import { applyTypeValue, filledLines, isBlank, lineProblem, newLine, withTrailingBlank, withoutMiddleBlanks, type LineRules, type SimLine } from '@/lib/sim-lines';
import { fromStored, getLineStore, toStoredFiles, toStoredMeta, type LineStore } from '@/lib/sim-lines-store';

export type LineStatus = { state: 'saving' } | { state: 'failed'; message: string };

export interface SaveSummary {
  saved: number;
  failed: number;
}

/** How long typing pauses before the text is written to the browser's storage. */
const WRITE_AFTER_MS = 400;

/**
 * The lines being written on a manual page. Keeps one empty line waiting at the end, keeps what is typed in the browser so a reload
 * gives it back, and saves the lines one after another with `run`. A line that cannot be saved stays, with the reason; the others go on.
 */
export function useSimLines({ pageKey, rules, store }: { pageKey: string; rules: LineRules; store?: LineStore }) {
  const [storage] = useState<LineStore>(() => store ?? getLineStore());
  const [lines, setLines] = useState<SimLine[]>(() => [newLine(rules)]);
  const [statuses, setStatuses] = useState<Record<string, LineStatus>>({});
  const [restored, setRestored] = useState(0);
  const [storageFailed, setStorageFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  /** What is already in storage, by line: its settings as text, and the file lists it was written with. */
  const written = useRef(new Map<string, { meta: string; photos: File[]; sketches: File[] }>());

  // Give back what was typed before the page was left.
  useEffect(() => {
    let cancelled = false;
    storage
      .list(pageKey)
      .then((stored) => {
        if (cancelled || stored.length === 0) return;
        const back = stored.map(fromStored);
        back.forEach((line, index) => written.current.set(line.id, { meta: JSON.stringify(toStoredMeta(line, index)), photos: line.photos, sketches: line.sketches }));
        // Anything typed while this was loading stays after what came back.
        setLines((current) => withTrailingBlank([...back, ...current.filter((line) => !isBlank(line))], rules));
        setRestored(back.length);
      })
      .catch(() => setStorageFailed(true));
    return () => {
      cancelled = true;
    };
    // The rules only decide what a new empty line starts with.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pageKey, storage]);

  // Write changes to storage: text after a pause, files as soon as they change.
  useEffect(() => {
    const timer = setTimeout(() => {
      const kept = new Map(filledLines(lines).map((line, index) => [line.id, { line, index }] as const));
      for (const id of [...written.current.keys()]) {
        if (kept.has(id)) continue;
        written.current.delete(id);
        storage.remove(pageKey, id).catch(() => setStorageFailed(true));
      }
      for (const { line, index } of kept.values()) {
        const meta = JSON.stringify(toStoredMeta(line, index));
        const before = written.current.get(line.id);
        if (before?.meta !== meta) storage.putMeta(pageKey, toStoredMeta(line, index)).catch(() => setStorageFailed(true));
        if (!before || before.photos !== line.photos || before.sketches !== line.sketches) {
          if (before || line.photos.length + line.sketches.length > 0) storage.putFiles(pageKey, line.id, toStoredFiles(line)).catch(() => setStorageFailed(true));
        }
        written.current.set(line.id, { meta, photos: line.photos, sketches: line.sketches });
      }
    }, WRITE_AFTER_MS);
    return () => clearTimeout(timer);
  }, [lines, pageKey, storage]);

  const update = useCallback(
    (id: string, patch: Partial<SimLine>) => {
      setLines((current) => withTrailingBlank(current.map((line) => (line.id === id ? { ...line, ...patch } : line)), rules));
      setStatuses((current) => {
        if (!(id in current)) return current;
        const { [id]: _gone, ...rest } = current;
        void _gone;
        return rest;
      });
    },
    [rules],
  );

  const setType = useCallback(
    (id: string, value: string) => {
      const change = applyTypeValue(value);
      if (change) update(id, change);
    },
    [update],
  );

  const remove = useCallback(
    (id: string) => setLines((current) => withTrailingBlank(current.filter((line) => line.id !== id), rules)),
    [rules],
  );

  /** Called when a person leaves a line: emptied lines in the middle go. */
  const tidy = useCallback(() => setLines((current) => withTrailingBlank(withoutMiddleBlanks(current), rules)), [rules]);

  /** Saves every line that has something on it, in the order written, one after another. */
  const saveAll = useCallback(
    async (run: (line: SimLine) => Promise<void>): Promise<SaveSummary> => {
      if (busy) return { saved: 0, failed: 0 };
      setBusy(true);
      const summary: SaveSummary = { saved: 0, failed: 0 };
      try {
        for (const line of filledLines(lines)) {
          const problem = lineProblem(line, rules);
          if (problem) {
            summary.failed += 1;
            setStatuses((current) => ({ ...current, [line.id]: { state: 'failed', message: problem } }));
            continue;
          }
          setStatuses((current) => ({ ...current, [line.id]: { state: 'saving' } }));
          try {
            await run(line);
            summary.saved += 1;
            setLines((current) => withTrailingBlank(current.filter((entry) => entry.id !== line.id), rules));
            setStatuses((current) => {
              const { [line.id]: _done, ...rest } = current;
              void _done;
              return rest;
            });
          } catch (error) {
            summary.failed += 1;
            setStatuses((current) => ({ ...current, [line.id]: { state: 'failed', message: errorMessage(error) } }));
          }
        }
      } finally {
        setBusy(false);
      }
      return summary;
    },
    [busy, lines, rules],
  );

  return {
    lines,
    statuses,
    ready: filledLines(lines).length,
    restored,
    persistent: storage.persistent && !storageFailed,
    busy,
    update,
    setType,
    remove,
    tidy,
    saveAll,
  };
}
