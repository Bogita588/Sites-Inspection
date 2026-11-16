import { and, eq } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';
import { db } from '../../src/database/index.js';
import { auditLogs } from '../../src/database/schema/cross-cutting.js';
import { buildFixture, type Fixture } from '../setup/fixture.js';

let f: Fixture;
beforeAll(async () => {
  f = await buildFixture();
});

const P = () => `/projects/${f.projectId}`;
const open = async (body: object = {}, who = 'consultant') => f.post(who, `${P()}/site-visits`, { purpose: 'Pre-pour inspection of the Level 3 slab', ...body });
const tick = (who: string, visit: string, reportKinds: string[]) => f.patch(who, `${P()}/site-visits/${visit}`, { reportKinds });

describe('the checklist at the top of a page: site report, site instructions, site incident', () => {
  it('is empty unless it was ticked, and any combination can be ticked when the inspection is opened', async () => {
    const plain = await open();
    expect(plain.status).toBe(201);
    expect(plain.body.data.reportKinds).toEqual([]);
    const ticked = await open({ reportKinds: ['site_report', 'site_incident'] });
    expect(ticked.body.data.reportKinds).toEqual(['site_report', 'site_incident']);
    expect((await open({ reportKinds: ['site_instruction', 'site_instruction'] })).body.data.reportKinds).toEqual(['site_instruction']);
  });

  it('refuses anything that is not one of the three', async () => {
    for (const bad of [['site_visit'], ['SITE_REPORT'], [''], 'site_report', ['site_report', 'site_instruction', 'site_incident', 'site_report']]) {
      expect((await open({ reportKinds: bad })).status, JSON.stringify(bad)).toBe(400);
    }
  });

  it('is shown on the page and in the list to every party', async () => {
    const visit = (await open({ reportKinds: ['site_instruction'] })).body.data.id as string;
    for (const who of ['consultant', 'cow', 'pm', 'contractor', 'client', 'mce']) {
      expect((await f.get(who, `${P()}/sim/${visit}`)).body.data.visit.reportKinds, who).toEqual(['site_instruction']);
      const listed = ((await f.get(who, `${P()}/sim`)).body.data as { id: string; reportKinds: string[] }[]).find((entry) => entry.id === visit);
      expect(listed?.reportKinds, who).toEqual(['site_instruction']);
    }
  });

  it('is ticked and unticked by those who write on the page, while it is open', async () => {
    const visit = (await open()).body.data.id as string;
    expect((await tick('consultant', visit, ['site_report'])).body.data.reportKinds).toEqual(['site_report']);
    expect((await tick('cow', visit, ['site_report', 'site_incident'])).body.data.reportKinds).toEqual(['site_report', 'site_incident']);
    expect((await tick('cow', visit, [])).body.data.reportKinds).toEqual([]);
  });

  it('is left alone by everyone who only reads: the main consultant, the contractor and the client', async () => {
    const visit = (await open()).body.data.id as string;
    for (const who of ['mce', 'contractor', 'client']) expect((await tick(who, visit, ['site_report'])).status, who).toBe(403);
    expect((await f.get('pm', `${P()}/sim/${visit}`)).body.data.visit.reportKinds).toEqual([]);
    // The project manager writes on the page as a consultant, so may tick it.
    expect((await tick('pm', visit, ['site_report'])).status).toBe(200);
    await tick('pm', visit, []);
  });

  it('is locked once the inspection is closed', async () => {
    const visit = (await open({ reportKinds: ['site_report'] })).body.data.id as string;
    expect((await f.post('pm', `${P()}/site-visits/${visit}/close`, { attendedUserIds: [f.ids['consultant']] })).status).toBe(200);
    expect((await tick('consultant', visit, [])).status).toBe(409);
    expect((await f.get('pm', `${P()}/sim/${visit}`)).body.data.visit.reportKinds).toEqual(['site_report']);
  });

  it('records who changed it, and says nothing when nothing changed', async () => {
    const visit = (await open()).body.data.id as string;
    await tick('consultant', visit, ['site_incident']);
    await tick('consultant', visit, ['site_incident']);
    const entries = await db.select().from(auditLogs).where(and(eq(auditLogs.entityId, visit), eq(auditLogs.action, 'site_visit.report_kinds_changed')));
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ previousValue: { reportKinds: [] }, newValue: { reportKinds: ['site_incident'] } });
  });

  it('refuses an unknown kind and an empty request on an existing page', async () => {
    const visit = (await open()).body.data.id as string;
    expect((await tick('consultant', visit, ['weather'])).status).toBe(400);
    expect((await f.patch('consultant', `${P()}/site-visits/${visit}`, {})).status).toBe(400);
    expect((await f.patch('consultant', `${P()}/site-visits/${visit}`, { reportKinds: [], purpose: 'Renamed' })).status).toBe(400);
  });
});
