import { eq } from 'drizzle-orm';
import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { db } from '../../src/database/index.js';
import { projectSlugHistory } from '../../src/database/schema/projects.js';
import { slugify } from '../../src/shared/utils/slug.js';
import { buildFixture, type Fixture } from '../setup/fixture.js';

let fx: Fixture;
beforeAll(async () => {
  fx = await buildFixture();
});

const lookup = (who: string, key: string) => fx.get(who, `/projects/lookup/${encodeURIComponent(key)}`);

describe('turning a name into a web address', () => {
  it('keeps letters and digits, joins the rest with single dashes, and never returns nothing', () => {
    expect(slugify('Kilimani Primary School')).toBe('kilimani-primary-school');
    expect(slugify('  Ngong Road Clinic (Phase 2)!  ')).toBe('ngong-road-clinic-phase-2');
    expect(slugify('Café Université Block')).toBe('cafe-universite-block');
    expect(slugify('***')).toBe('project');
    expect(slugify('a'.repeat(200)).length).toBeLessThanOrEqual(80);
  });
});

describe('the address of a project', () => {
  let first: { id: string; slug: string };
  let second: { id: string; slug: string };

  it('is made from its name when it is created, with a number added when the name is already taken', async () => {
    const a = await fx.post('ict', '/projects', { name: 'Kilimani Primary School' });
    const b = await fx.post('ict', '/projects', { name: 'Kilimani Primary School' });
    expect(a.status).toBe(201);
    expect(a.body.data.slug).toBe('kilimani-primary-school');
    expect(b.body.data.slug).toBe('kilimani-primary-school-2');
    first = { id: a.body.data.id, slug: a.body.data.slug };
    second = { id: b.body.data.id, slug: b.body.data.slug };
    // It is part of what the project shows.
    expect((await fx.get('ict', `/projects/${first.id}`)).body.data.slug).toBe(first.slug);
    const listed = (await fx.get('ict', '/projects')).body.data as { id: string; slug: string }[];
    expect(listed.find((project) => project.id === second.id)?.slug).toBe(second.slug);
  });

  it('finds the project from its address, or from the id an old link was made with, and says which address is current', async () => {
    for (const key of [first.slug, first.id, first.slug.toUpperCase()]) {
      const found = await lookup('ict', key);
      expect(found.status, key).toBe(200);
      expect(found.body.data).toEqual({ id: first.id, slug: first.slug });
    }
  });

  it('is not found for an address nobody has, or one that cannot be an address', async () => {
    expect((await lookup('ict', 'no-such-project')).status).toBe(404);
    expect((await lookup('ict', 'a b/../c')).status).toBe(404);
    expect((await lookup('ict', '00000000-0000-4000-8000-000000000000')).status).toBe(404);
  });

  it('cannot be used to find a project the person has no part in: it looks the same as one that does not exist', async () => {
    const own = await fx.post('ict', '/projects', { name: 'Consultant-led tower', projectManagerUserId: fx.ids['consultant'] });
    expect(own.status).toBe(201);
    expect((await lookup('consultant', own.body.data.slug)).status).toBe(200);
    for (const who of ['contractor', 'client', 'cow', 'pm']) {
      expect((await lookup(who, own.body.data.slug)).status, who).toBe(404);
      expect((await lookup(who, own.body.data.id)).status, who).toBe(404);
    }
    expect((await lookup('ict', own.body.data.slug)).status).toBe(200);
  });

  it('needs a signed-in person', async () => {
    const response = await request(fx.app).get(`/api/v1/projects/lookup/${first.slug}`);
    expect(response.status).toBe(401);
  });
});

describe('renaming a project', () => {
  it('gives it the address of its new name, and the old address still finds it, pointing to the new one', async () => {
    const created = await fx.post('ict', '/projects', { name: 'Old Hospital Wing', projectManagerUserId: fx.ids['consultant'] });
    const id = created.body.data.id as string;
    const renamed = await fx.patch('ict', `/projects/${id}`, { expectedVersion: created.body.data.version, name: 'Mama Lucy Hospital Wing' });
    expect(renamed.status).toBe(200);
    expect(renamed.body.data.slug).toBe('mama-lucy-hospital-wing');

    expect((await lookup('consultant', 'old-hospital-wing')).body.data).toEqual({ id, slug: 'mama-lucy-hospital-wing' });
    expect((await lookup('consultant', 'mama-lucy-hospital-wing')).body.data).toEqual({ id, slug: 'mama-lucy-hospital-wing' });
    const kept = await db.select().from(projectSlugHistory).where(eq(projectSlugHistory.projectId, id));
    expect(kept.map((row) => row.slug)).toEqual(['old-hospital-wing']);
  });

  it('does not let a new project take an address a project used to have, so an old link never opens the wrong project', async () => {
    const other = await fx.post('ict', '/projects', { name: 'Old Hospital Wing' });
    expect(other.body.data.slug).toBe('old-hospital-wing-2');
  });

  it('lets the project take its own old address back', async () => {
    const created = await fx.post('ict', '/projects', { name: 'Library Annex', projectManagerUserId: fx.ids['consultant'] });
    const id = created.body.data.id as string;
    const once = await fx.patch('ict', `/projects/${id}`, { expectedVersion: created.body.data.version, name: 'Library Extension' });
    const back = await fx.patch('ict', `/projects/${id}`, { expectedVersion: once.body.data.version, name: 'Library Annex' });
    expect(back.status).toBe(200);
    expect(back.body.data.slug).toBe('library-annex');
    expect((await lookup('consultant', 'library-annex')).body.data).toEqual({ id, slug: 'library-annex' });
    expect((await lookup('consultant', 'library-extension')).body.data).toEqual({ id, slug: 'library-annex' });
  });

  it('keeps the address when something other than the name changes', async () => {
    const created = await fx.post('ict', '/projects', { name: 'Stable Address Plaza', projectManagerUserId: fx.ids['consultant'] });
    const changed = await fx.patch('ict', `/projects/${created.body.data.id}`, { expectedVersion: created.body.data.version, description: 'Now with a description' });
    expect(changed.body.data.slug).toBe('stable-address-plaza');
    expect(await db.select().from(projectSlugHistory).where(eq(projectSlugHistory.projectId, created.body.data.id))).toHaveLength(0);
  });
});
