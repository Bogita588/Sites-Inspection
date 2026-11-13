import { withTransaction } from '../../database/transaction.js';
import { ConflictError } from '../../shared/errors/conflict-error.js';
import { NotFoundError } from '../../shared/errors/not-found-error.js';
import type { AuthContext } from '../../shared/types/express-auth.js';
import { recordAudit } from '../audit-logs/index.js';
import * as repo from './disciplines.repository.js';
import type { CreateDisciplineInput, UpdateDisciplineInput } from './disciplines.validation.js';

export interface RequestMeta {
  requestId: string;
}

/** Reference data: the disciplines people and records can be tagged with. Only the active ones. */
export const listDisciplines = () => repo.listActiveDisciplines();

/** For the administrator: every discipline, including those no longer offered. */
export const listAllDisciplines = () => repo.listAllDisciplines();

/** "Engineer (civil and structural)" becomes "engineer_civil_and_structural". */
export const keyFor = (name: string): string => name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 60);

export async function createDiscipline(actor: AuthContext, input: CreateDisciplineInput, meta: RequestMeta) {
  const key = keyFor(input.name);
  if (key.length < 2) throw new ConflictError('Give the discipline a name with letters in it');
  if (await repo.findDisciplineByKey(key)) throw new ConflictError('A discipline with this name already exists');
  return withTransaction(async (tx) => {
    const row = await repo.insertDiscipline({ key, name: input.name, shortCode: input.shortCode ?? null, mayBePm: input.mayBePm }, tx);
    await recordAudit(tx, { actorUserId: actor.userId, action: 'discipline.created', entityType: 'discipline', entityId: row.id, newValue: { key, name: row.name, shortCode: row.shortCode, mayBePm: row.mayBePm }, requestId: meta.requestId });
    return row;
  });
}

export async function updateDiscipline(actor: AuthContext, id: string, input: UpdateDisciplineInput, meta: RequestMeta) {
  const current = await repo.findDiscipline(id);
  if (!current) throw new NotFoundError('Discipline not found');
  const changes: Partial<typeof current> = {};
  const previous: Record<string, unknown> = {};
  const next: Record<string, unknown> = {};
  const note = <K extends 'name' | 'shortCode' | 'mayBePm' | 'isActive'>(key: K, value: (typeof current)[K] | undefined) => {
    if (value === undefined || value === current[key]) return;
    changes[key] = value;
    previous[key] = current[key];
    next[key] = value;
  };
  note('name', input.name);
  note('shortCode', input.shortCode);
  note('mayBePm', input.mayBePm);
  note('isActive', input.isActive);
  if (Object.keys(changes).length === 0) return current;
  return withTransaction(async (tx) => {
    const row = await repo.updateDiscipline(id, changes, tx);
    await recordAudit(tx, { actorUserId: actor.userId, action: 'discipline.updated', entityType: 'discipline', entityId: id, previousValue: previous, newValue: next, requestId: meta.requestId });
    return row!;
  });
}
