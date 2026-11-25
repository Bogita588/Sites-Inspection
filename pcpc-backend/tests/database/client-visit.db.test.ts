import { beforeAll, describe, expect, it, vi } from 'vitest';
import { createFakeStorage } from '../setup/fake-storage.js';
import { overrideStorage } from '../../src/infrastructure/storage/index.js';

vi.hoisted(() => {
  process.env['RATE_LIMIT_MAX'] = '100000';
});
import { buildFixture, type Fixture } from '../setup/fixture.js';

let fx: Fixture;
beforeAll(async () => {
  overrideStorage(createFakeStorage());
  fx = await buildFixture();
});

const P = () => `/projects/${fx.projectId}`;
const open = (who: string, over: object = {}) => fx.post(who, `${P()}/site-visits`, { purpose: 'A visit', ...over });
const suggest = (who: string, siteVisitId: string, description = 'Move the entrance ramp to the east side') => fx.post(who, `${P()}/suggestions`, { siteVisitId, description });

describe('the client side and an inspection', () => {
  it('adds suggestions to an open page the team is working on, and nothing else', async () => {
    const visit = (await open('pm')).body.data.id as string;
    const page = (await fx.get('client', `${P()}/sim/${visit}`)).body.data;
    expect(page).toMatchObject({ canWrite: false, canSuggest: true, canClose: false });
    expect((await suggest('client', visit)).status).toBe(201);
    expect((await fx.post('client', `${P()}/sim/${visit}/entries`, { observations: [{ description: 'Not allowed to write this' }] })).status).toBe(403);
    // Everyone on the page sees the suggestion straight away, with the client's name.
    const seen = (await fx.get('consultant', `${P()}/sim/${visit}`)).body.data.entries.suggestions as { description: string }[];
    expect(seen.map((entry) => entry.description)).toContain('Move the entrance ramp to the east side');
  });

  it('takes nothing more once the page is closed, or before it is started', async () => {
    const visit = (await open('pm')).body.data.id as string;
    expect((await fx.post('pm', `${P()}/site-visits/${visit}/close`, { attendedUserIds: [fx.ids['pm']] })).status).toBe(200);
    expect((await suggest('client', visit)).status).toBe(409);
    const later = (await open('pm', { startNow: false, scheduledAt: new Date(Date.now() + 86_400_000).toISOString() })).body.data.id as string;
    expect((await suggest('client', later)).status).toBe(409);
  });

  it('lets the client open a visit of their own when they are on site alone, and the project manager close it without any earlier-instruction report', async () => {
    // An instruction is open, so an ordinary inspection could not close until it was reported on.
    const source = (await open('consultant')).body.data.id as string;
    await fx.post('consultant', `${P()}/sim/${source}/entries`, { instructions: [{ title: 'Open work', body: 'Repair the column', instructionType: 'defect_rectification', dueDate: '2027-02-01' }] });
    const mine = await open('client', { visitType: 'client_visit', purpose: 'Client alone on site' });
    expect(mine.status).toBe(201);
    expect(mine.body.data.visitType).toBe('client_visit');
    const id = mine.body.data.id as string;
    expect((await suggest('client', id)).status).toBe(201);
    // The client cannot close it themselves; the project manager does, and the open instruction does not stop them.
    expect((await fx.post('client', `${P()}/site-visits/${id}/close`, { attendedUserIds: [fx.ids['client']] })).status).toBe(403);
    expect((await fx.post('pm', `${P()}/site-visits/${id}/close`, { attendedUserIds: [fx.ids['client']] })).status).toBe(200);
    // An ordinary inspection is still held to the report.
    const owned = (await open('consultant')).body.data.id as string;
    const ordinary = await fx.post('pm', `${P()}/site-visits/${owned}/close`, { attendedUserIds: [fx.ids['pm']] });
    expect(ordinary.status).toBe(409);
  });
});

describe('the project manager answers a suggestion in one of two ways', () => {
  it('approves it, so an instruction is written from it, or closes it with a reason and no instruction', async () => {
    const a = (await fx.post('client', `${P()}/suggestions`, { description: 'Add a handrail on the north stair' })).body.data.id as string;
    expect((await fx.post('pm', `${P()}/suggestions/${a}/decision`, { decision: 'accepted' })).body.data.status).toBe('accepted');
    const written = await fx.post('consultant', `${P()}/instructions`, { instructionType: 'design_change', dueDate: '2027-02-01', body: 'Fit a handrail on the north stair', suggestionId: a });
    expect(written.status).toBe(201);
    const b = (await fx.post('client', `${P()}/suggestions`, { description: 'Paint the roof blue' })).body.data.id as string;
    expect((await fx.post('pm', `${P()}/suggestions/${b}/decision`, { decision: 'declined' })).status).toBe(400);
    expect((await fx.post('pm', `${P()}/suggestions/${b}/decision`, { decision: 'declined', reason: 'Not part of the approved design' })).body.data.status).toBe('declined');
    expect((await fx.post('pm', `${P()}/suggestions/${b}/decision`, { decision: 'noted', reason: 'x' })).status).toBe(400);
  });
});
