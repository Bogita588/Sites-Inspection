import { eq } from 'drizzle-orm';
import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { db } from '../../src/database/index.js';
import { instructions } from '../../src/database/schema/site-operations.js';
import { buildFixture, type Fixture } from '../setup/fixture.js';

let f: Fixture;
beforeAll(async () => {
  f = await buildFixture();
});

const P = () => `/projects/${f.projectId}`;
type Inspection = { id: string; projectId: string; projectName: string; projectReference: string; reference: string; scheduledAt: string | null; status: string };
type Entry = { projectId: string; role: string | null; organisationRole: string | null; openInspections: number; awaitingYou: number };
const overview = async (who: string) => {
  const response = await f.get(who, '/me/overview');
  expect(response.status, who).toBe(200);
  return response.body.data as { projects: Entry[]; inspections: Inspection[] };
};
const open = (who: string, over: object = {}) => f.post(who, `${P()}/site-visits`, { purpose: 'Inspection', ...over });
const mine = (data: { projects: Entry[] }) => data.projects.find((p) => p.projectId === f.projectId)!;

describe('the schedule: open inspections across a person\'s projects', () => {
  let scheduledSoon = '';
  let scheduledLater = '';
  let unscheduled = '';
  let closed = '';

  beforeAll(async () => {
    const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString();
    scheduledLater = (await open('pm', { purpose: 'Later inspection', scheduledAt: day(5) })).body.data.id;
    scheduledSoon = (await open('consultant', { purpose: 'Soon inspection', scheduledAt: day(1) })).body.data.id;
    unscheduled = (await open('contractor', { purpose: 'Unscheduled inspection' })).body.data.id;
    closed = (await open('pm', { purpose: 'Closed inspection', scheduledAt: day(0) })).body.data.id;
    expect((await f.post('pm', `${P()}/site-visits/${closed}/close`, { attendedUserIds: [f.ids['pm']] })).status).toBe(200);
  });

  it('lists the open ones with their project, soonest date first and the undated ones after', async () => {
    const { inspections } = await overview('pm');
    const ids = inspections.map((i) => i.id);
    expect(ids).toEqual([scheduledSoon, scheduledLater, unscheduled]);
    expect(inspections[0]).toMatchObject({ projectId: f.projectId, projectName: expect.any(String), projectReference: expect.any(String), status: 'open' });
    expect(inspections[2]!.scheduledAt).toBeNull();
  });

  it('leaves out closed inspections', async () => {
    expect((await overview('pm')).inspections.map((i) => i.id)).not.toContain(closed);
  });

  it('shows everyone on the project the same schedule, the client side included', async () => {
    for (const who of ['consultant', 'contractor', 'cow', 'client']) expect((await overview(who)).inspections.map((i) => i.id), who).toEqual([scheduledSoon, scheduledLater, unscheduled]);
  });

  it('shows nothing to the administrator, who has no work screens and is on no project', async () => {
    const data = await overview('ict');
    expect(data.inspections).toEqual([]);
    expect(data.projects).toEqual([]);
  });

  it('shows the main consultant every project\'s inspections without being a member', async () => {
    const data = await overview('mce');
    expect(data.inspections.map((i) => i.id)).toEqual([scheduledSoon, scheduledLater, unscheduled]);
    expect(mine(data)).toMatchObject({ role: null, openInspections: 3 });
  });

  it('counts the open inspections of each project', async () => {
    for (const who of ['pm', 'consultant', 'contractor']) expect(mine(await overview(who)).openInspections, who).toBe(3);
  });

  it('tells each person their role on the project', async () => {
    expect(mine(await overview('pm'))).toMatchObject({ role: 'project_manager', organisationRole: 'consultant' });
    expect(mine(await overview('cow'))).toMatchObject({ role: 'clerk_of_works', organisationRole: 'client' });
    expect(mine(await overview('contractor'))).toMatchObject({ role: 'contractor_representative', organisationRole: 'contractor' });
  });

  it('requires a signed-in person', async () => {
    expect((await request(f.app).get('/api/v1/me/overview')).status).toBe(401);
  });
});

describe('what is waiting on me', () => {
  const make = (over: object = {}) => f.post('consultant', `${P()}/instructions`, { instructionType: 'work_sequence', dueDate: '2027-02-01', body: 'Do the work described here', ...over });
  const setStatus = (id: string, status: string) => db.update(instructions).set({ status }).where(eq(instructions.id, id));

  beforeAll(async () => {
    const issued = (await make()).body.data.id as string; // waits on the contractor
    const submitted = (await make()).body.data.id as string; // waits on the clerk of works
    const verified = (await make()).body.data.id as string; // waits on the project manager
    const alsoIssued = (await make()).body.data.id as string; // another one the contractor acts on: nothing is hidden from them
    await make(); // a draft: waits on nobody
    for (const id of [issued, submitted, verified, alsoIssued]) expect((await f.post('consultant', `${P()}/instructions/${id}/transitions`, { to: 'issued' })).status).toBe(200);
    await setStatus(submitted, 'submitted_for_verification');
    await setStatus(verified, 'site_verified');
  });

  it('counts the issued instructions for the contractor: each is in force and waits for an answer or the work', async () => {
    expect(mine(await overview('contractor')).awaitingYou).toBe(2);
  });

  it('counts, for the clerk of works, every issued instruction and the finished work waiting for them to check on site', async () => {
    expect(mine(await overview('cow')).awaitingYou).toBe(3);
  });

  it('counts, for the project manager, only what the clerk of works has verified while the project has a clerk of works', async () => {
    expect(mine(await overview('pm')).awaitingYou).toBe(1);
  });

  it('counts nothing for the client or the main consultant, and for a consultant only the work they may close themselves', async () => {
    for (const who of ['client', 'mce']) expect(mine(await overview(who)).awaitingYou, who).toBe(0);
    expect(mine(await overview('consultant')).awaitingYou).toBe(1); // the one the clerk of works has verified, which they wrote
  });

  it('counts, for whoever wrote an instruction, the contractor\'s question about it until it is answered', async () => {
    const id = (await make({ title: 'Question target' })).body.data.id as string;
    await f.post('consultant', `${P()}/instructions/${id}/transitions`, { to: 'issued' });
    await f.post('contractor', `${P()}/instructions/${id}/responses`, { kind: 'clarification_request', body: 'Which lintel type should be used?' });
    expect(mine(await overview('consultant')).awaitingYou).toBe(2);
    // Only the author is waited on: a colleague who did not write it has nothing waiting.
    expect(mine(await overview('mce')).awaitingYou).toBe(0);
    await f.post('consultant', `${P()}/instructions/${id}/responses`, { kind: 'clarification_reply', body: 'Use the precast type.' });
    expect(mine(await overview('consultant')).awaitingYou).toBe(1);
  });

  it('counts, for the project manager only, a suggestion waiting for a decision, until it is decided', async () => {
    const before = mine(await overview('pm')).awaitingYou;
    const written = await f.post('client', `${P()}/suggestions`, { description: 'Please add a ramp at the clinic entrance' });
    expect(written.status).toBe(201);
    const id = written.body.data.id as string;
    expect(mine(await overview('pm')).awaitingYou).toBe(before + 1);
    expect(mine(await overview('client')).awaitingYou).toBe(0);
    expect(mine(await overview('consultant')).awaitingYou).toBe(1);
    expect(mine(await overview('contractor')).awaitingYou).toBe(3);
    expect((await f.post('pm', `${P()}/suggestions/${id}/decision`, { decision: 'declined', reason: 'Not in the design' })).status).toBe(200);
    expect(mine(await overview('pm')).awaitingYou).toBe(before);
  });
});

describe('where what is waiting on me is marked', () => {
  const make = (over: object = {}) => f.post('consultant', `${P()}/instructions`, { instructionType: 'work_sequence', dueDate: '2027-02-01', body: 'Do the work described here', ...over });

  it('marks each instruction that waits on the viewer, and counts them on the inspection they were written on', async () => {
    const visit = (await open('pm', { purpose: 'Marked inspection' })).body.data.id as string;
    const onVisit = (await make({ title: 'Written on the visit', siteVisitId: visit })).body.data.id as string;
    const elsewhere = (await make({ title: 'Written elsewhere' })).body.data.id as string;
    for (const id of [onVisit, elsewhere]) expect((await f.post('consultant', `${P()}/instructions/${id}/transitions`, { to: 'issued' })).status).toBe(200);

    // To the clerk of works, both wait. The list says which, and the inspection list counts the one written on it.
    const marked = (await f.get('cow', `${P()}/instructions`)).body.data as { id: string; awaitingYou: boolean }[];
    expect(marked.find((entry) => entry.id === onVisit)?.awaitingYou).toBe(true);
    expect(marked.find((entry) => entry.id === elsewhere)?.awaitingYou).toBe(true);
    const pages = (await f.get('cow', `${P()}/sim`)).body.data as { id: string; awaitingYou: number }[];
    expect(pages.find((page) => page.id === visit)?.awaitingYou).toBe(1);
    // Everything the clerk of works is waited on for adds up to the number the sidebar shows.
    expect(marked.filter((entry) => entry.awaitingYou).length).toBe(mine(await overview('cow')).awaitingYou);

    // To the consultant who wrote them, only the one the clerk of works has verified waits: they may close it.
    const theirs = (await f.get('consultant', `${P()}/instructions`)).body.data as { awaitingYou: boolean }[];
    expect(theirs.filter((entry) => entry.awaitingYou)).toHaveLength(1);
  });
});
