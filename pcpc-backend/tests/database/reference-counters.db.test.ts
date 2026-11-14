import { and, eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../../src/database/index.js';
import { referenceCounters } from '../../src/database/schema/index.js';
import { withTransaction } from '../../src/database/transaction.js';
import { formatReference, nextReference } from '../../src/features/reference-counters/index.js';
import { insertProject, resetDatabase } from '../setup/db.js';

beforeEach(async () => {
  await resetDatabase();
});

function numberOf(reference: string): number {
  return Number(reference.split('-')[1]);
}

// Type-level checks, enforced by `pnpm typecheck` (never executed).
function typeLevelChecks(projectId: string): void {
  // @ts-expect-error tx is required.
  void nextReference(projectId, 'site_visit');
  // @ts-expect-error the root db is not a transaction.
  void nextReference(db, projectId, 'site_visit');
}

describe('nextReference', () => {
  it('gives 50 concurrent transactions 50 unique, gap-free numbers 1..50', async () => {
    const projectId = await insertProject();

    const references = await Promise.all(
      Array.from({ length: 50 }, () =>
        withTransaction((tx) => nextReference(tx, projectId, 'site_visit')),
      ),
    );

    expect(new Set(references).size).toBe(50);
    const numbers = references.map(numberOf).sort((a, b) => a - b);
    expect(numbers).toEqual(Array.from({ length: 50 }, (_, i) => i + 1));
    expect(references).toContain('SV-0001');
    expect(references).toContain('SV-0050');
  });

  it('counts projects and record types independently', async () => {
    const projectA = await insertProject();
    const projectB = await insertProject();

    const results = await withTransaction(async (tx) => [
      await nextReference(tx, projectA, 'site_visit'),
      await nextReference(tx, projectA, 'site_visit'),
      await nextReference(tx, projectA, 'instruction'),
      await nextReference(tx, projectB, 'site_visit'),
      await nextReference(tx, projectA, 'document'),
      await nextReference(tx, projectB, 'observation'),
    ]);

    expect(results).toEqual(['SV-0001', 'SV-0002', 'INS-0001', 'SV-0001', 'DOC-0001', 'OBS-0001']);
  });

  it('pads to 4 digits and never truncates above 9999', async () => {
    const projectId = await insertProject();
    await db
      .insert(referenceCounters)
      .values({ projectId, recordType: 'site_visit', lastNumber: 9999 });

    const reference = await withTransaction((tx) => nextReference(tx, projectId, 'site_visit'));

    expect(reference).toBe('SV-10000');
    expect(formatReference('site_visit', 12)).toBe('SV-0012');
  });

  it('does not advance the counter when its transaction fails', async () => {
    const projectId = await insertProject();
    await withTransaction((tx) => nextReference(tx, projectId, 'document')); // DOC-0001 committed

    await expect(
      withTransaction(async (tx) => {
        await nextReference(tx, projectId, 'document');
        throw new Error('insert of the document failed');
      }),
    ).rejects.toThrow('insert of the document failed');

    const [row] = await db
      .select()
      .from(referenceCounters)
      .where(
        and(eq(referenceCounters.projectId, projectId), eq(referenceCounters.recordType, 'document')),
      );
    expect(row?.lastNumber).toBe(1);
    expect(await withTransaction((tx) => nextReference(tx, projectId, 'document'))).toBe('DOC-0002');
  });

  it('requires a transaction at the type level', () => {
    expect(typeof typeLevelChecks).toBe('function');
  });
});
