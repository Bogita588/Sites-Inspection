/**
 * lib/sim-lines-store.ts
 *
 * Keeps the lines a person has typed onto a Site Instruction Manual page but not yet saved, so a phone that sleeps, loses signal or
 * reloads gives them back. Text and settings are small and written often; the photos and sketches are large and written only when they
 * change. Uses the browser's IndexedDB (which can hold files); where that is blocked, an in-memory copy keeps the page working and the
 * page says its lines will not survive a reload.
 */
import { getCaption, setCaption } from '@/lib/photo-caption';
import type { LineKind, SimLine } from '@/lib/sim-lines';
import type { InstructionType } from '@/types/api';

export interface StoredMeta {
  id: string;
  order: number;
  kind: LineKind;
  instructionType: InstructionType | '';
  text: string;
  deadline: string;
  title: string;
  disciplineId: string;
  locationText: string;
  onBehalfOfName: string;
  observationId: string;
  organisationId: string;
}

export interface StoredFile {
  file: File;
  caption?: string;
  role: 'photo' | 'sketch';
}

export interface StoredLine {
  meta: StoredMeta;
  files: StoredFile[];
}

export interface LineStore {
  /** False when the lines are only held in memory for this visit to the page. */
  readonly persistent: boolean;
  list(pageKey: string): Promise<StoredLine[]>;
  putMeta(pageKey: string, meta: StoredMeta): Promise<void>;
  putFiles(pageKey: string, lineId: string, files: StoredFile[]): Promise<void>;
  remove(pageKey: string, lineId: string): Promise<void>;
}

// ---- A line to and from what is stored ------------------------------------------------------------------------------------------------

export function toStoredMeta(line: SimLine, order: number): StoredMeta {
  return {
    id: line.id,
    order,
    kind: line.kind,
    instructionType: line.instructionType,
    text: line.text,
    deadline: line.deadline,
    title: line.title,
    disciplineId: line.disciplineId,
    locationText: line.locationText,
    onBehalfOfName: line.onBehalfOfName,
    observationId: line.observationId,
    organisationId: line.organisationId,
  };
}

export function toStoredFiles(line: Pick<SimLine, 'photos' | 'sketches'>): StoredFile[] {
  const entry = (file: File, role: StoredFile['role']): StoredFile => {
    const caption = getCaption(file);
    return { file, role, ...(caption ? { caption } : {}) };
  };
  return [...line.photos.map((file) => entry(file, 'photo')), ...line.sketches.map((file) => entry(file, 'sketch'))];
}

export function fromStored({ meta, files }: StoredLine): SimLine {
  const pick = (role: StoredFile['role']) =>
    files
      .filter((item) => item.role === role)
      .map((item) => {
        if (item.caption) setCaption(item.file, item.caption);
        return item.file;
      });
  const { order: _order, ...rest } = meta;
  void _order;
  return { ...rest, photos: pick('photo'), sketches: pick('sketch') };
}

// ---- In memory ------------------------------------------------------------------------------------------------------------------------

export function createMemoryStore(): LineStore {
  const metas = new Map<string, StoredMeta>();
  const files = new Map<string, StoredFile[]>();
  const key = (pageKey: string, id: string) => `${pageKey}|${id}`;
  return {
    persistent: false,
    async list(pageKey) {
      return [...metas.entries()]
        .filter(([k]) => k.startsWith(`${pageKey}|`))
        .map(([k, meta]) => ({ meta, files: files.get(k) ?? [] }))
        .sort((a, b) => a.meta.order - b.meta.order);
    },
    async putMeta(pageKey, meta) {
      metas.set(key(pageKey, meta.id), meta);
    },
    async putFiles(pageKey, lineId, list) {
      files.set(key(pageKey, lineId), list);
    },
    async remove(pageKey, lineId) {
      metas.delete(key(pageKey, lineId));
      files.delete(key(pageKey, lineId));
    },
  };
}

// ---- IndexedDB ------------------------------------------------------------------------------------------------------------------------

const DB_NAME = 'pcpc-sim-lines';
const STORE = 'lines';
const SEP = '\u0000';

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB request failed'));
  });
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const opening = indexedDB.open(DB_NAME, 1);
    opening.onupgradeneeded = () => opening.result.createObjectStore(STORE);
    opening.onsuccess = () => resolve(opening.result);
    opening.onerror = () => reject(opening.error ?? new Error('IndexedDB could not be opened'));
    opening.onblocked = () => reject(new Error('IndexedDB is blocked'));
  });
}

/** The browser's own storage, or null when this browser has none or blocks it (private windows on some browsers). */
export function createIndexedDbStore(): LineStore | null {
  if (typeof indexedDB === 'undefined') return null;
  let database: Promise<IDBDatabase> | null = null;
  const db = () => (database ??= openDatabase());
  const metaKey = (pageKey: string, id: string) => `${pageKey}${SEP}${id}${SEP}meta`;
  const filesKey = (pageKey: string, id: string) => `${pageKey}${SEP}${id}${SEP}files`;

  async function store(mode: IDBTransactionMode): Promise<IDBObjectStore> {
    return (await db()).transaction(STORE, mode).objectStore(STORE);
  }

  return {
    persistent: true,
    async list(pageKey) {
      const range = IDBKeyRange.bound(`${pageKey}${SEP}`, `${pageKey}${SEP}￿`);
      const keys = (await request((await store('readonly')).getAllKeys(range))) as string[];
      const result: StoredLine[] = [];
      for (const key of keys.filter((entry) => entry.endsWith(`${SEP}meta`))) {
        const meta = (await request((await store('readonly')).get(key))) as StoredMeta | undefined;
        if (!meta) continue;
        const files = ((await request((await store('readonly')).get(filesKey(pageKey, meta.id)))) as StoredFile[] | undefined) ?? [];
        result.push({ meta, files });
      }
      return result.sort((a, b) => a.meta.order - b.meta.order);
    },
    async putMeta(pageKey, meta) {
      await request((await store('readwrite')).put(meta, metaKey(pageKey, meta.id)));
    },
    async putFiles(pageKey, lineId, files) {
      const target = await store('readwrite');
      if (files.length === 0) await request(target.delete(filesKey(pageKey, lineId)));
      else await request(target.put(files, filesKey(pageKey, lineId)));
    },
    async remove(pageKey, lineId) {
      const target = await store('readwrite');
      await request(target.delete(metaKey(pageKey, lineId)));
      await request((await store('readwrite')).delete(filesKey(pageKey, lineId)));
    },
  };
}

/** The best store this browser offers. */
export function getLineStore(): LineStore {
  try {
    return createIndexedDbStore() ?? createMemoryStore();
  } catch {
    return createMemoryStore();
  }
}
