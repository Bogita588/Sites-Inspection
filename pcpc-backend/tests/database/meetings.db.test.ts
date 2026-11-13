import { beforeAll, describe, expect, it } from 'vitest';
import { buildFixture, type Fixture } from '../setup/fixture.js';

let f: Fixture;
let meetingId = '';
let internalMeetingId = '';
let instructionId = '';
let contractorActionId = '';
let consultantActionId = '';

const meetings = () => `/projects/${f.projectId}/meetings`;
const move = (who: string, id: string, body: object) => f.post(who, `${meetings()}/${id}/transitions`, body);

beforeAll(async () => {
  f = await buildFixture();
});

describe('scheduling', () => {
  it('lets a project manager schedule a numbered meeting with attendees', async () => {
    const created = await f.post('pm', meetings(), {
      meetingType: 'progress',
      title: 'Monthly progress meeting',
      scheduledAt: '2026-12-01T09:00:00+03:00',
      attendeeUserIds: [f.ids['consultant'], f.ids['contractor']],
      agenda: '1. Programme. 2. Open defects.',
    });
    expect(created.status).toBe(201);
    expect(created.body.data).toMatchObject({ reference: 'MTG-0001', status: 'scheduled' });
    expect(created.body.data).not.toHaveProperty('deletedAt');
    meetingId = created.body.data.id as string;
  });

  it('refuses contractors as organisers and people who are not on the project as attendees', async () => {
    const body = { meetingType: 'site', title: 'Site meeting', scheduledAt: '2026-12-02T09:00:00+03:00' };
    expect((await f.post('contractor', meetings(), body)).status).toBe(403);
    expect((await f.post('pm', meetings(), { ...body, attendeeUserIds: [f.ids['ict']] })).status).toBe(400);
  });

  it('shows the meeting to the contractor and hides internal meetings and everything from the client', async () => {
    const internal = await f.post('consultant', meetings(), { meetingType: 'technical_coordination', title: 'Design clash review', scheduledAt: '2026-12-03T09:00:00+03:00', visibility: 'internal' });
    internalMeetingId = internal.body.data.id as string;

    const asContractor = await f.get('contractor', meetings());
    expect(asContractor.body.data.map((m: { id: string }) => m.id)).toEqual([meetingId]);
    expect((await f.get('contractor', `${meetings()}/${internalMeetingId}`)).status).toBe(404);
    expect((await f.get('client', `${meetings()}/${meetingId}`)).status).toBe(404);
    expect((await f.get('contractor', `${meetings()}/${meetingId}`)).body.data.attendees).toHaveLength(2);
  });

  it('only records decisions and actions after the meeting is held', async () => {
    expect((await f.post('consultant', `${meetings()}/${meetingId}/items`, { kind: 'decision', description: 'Too early' })).status).toBe(409);
    expect((await move('contractor', meetingId, { to: 'held' })).status).toBe(403);
    expect((await move('pm', meetingId, { to: 'minutes_issued' })).status).toBe(409);
  });
});

describe('holding the meeting', () => {
  it('records who attended, separate from who was invited', async () => {
    const held = await move('pm', meetingId, { to: 'held', attendedUserIds: [f.ids['consultant']], minutes: 'Draft minutes: programme reviewed.' });
    expect(held.status).toBe(200);
    expect(held.body.data.status).toBe('held');
    const detail = await f.get('pm', `${meetings()}/${meetingId}`);
    const attendance = Object.fromEntries((detail.body.data.attendees as { userId: string; attendance: string }[]).map((a) => [a.userId, a.attendance]));
    expect(attendance[f.ids['consultant']!]).toBe('attended');
    expect(attendance[f.ids['contractor']!]).toBe('absent');
  });

  it('records decisions and actions, and only checks that an owner is a project member', async () => {
    const decision = await f.post('consultant', `${meetings()}/${meetingId}/items`, { kind: 'decision', description: 'Slab pour moves to Friday.' });
    expect(decision.status).toBe(201);
    expect(decision.body.data.status).toBe('recorded');
    expect((await f.post('consultant', `${meetings()}/${meetingId}/items`, { kind: 'decision', description: 'Bad decision', ownerUserId: f.ids['pm'] })).status).toBe(400);

    const mine = await f.post('consultant', `${meetings()}/${meetingId}/items`, { kind: 'action', description: 'Submit revised method statement', ownerUserId: f.ids['contractor'], dueDate: '2020-01-01' });
    expect(mine.status).toBe(201);
    expect(mine.body.data).toMatchObject({ status: 'open', isOverdue: true });
    contractorActionId = mine.body.data.id as string;

    const other = await f.post('consultant', `${meetings()}/${meetingId}/items`, { kind: 'action', description: 'Issue revised drawings', ownerUserId: f.ids['consultant'] });
    consultantActionId = other.body.data.id as string;
    expect((await f.post('consultant', `${meetings()}/${meetingId}/items`, { kind: 'action', description: 'Bad owner', ownerUserId: f.ids['ict'] })).status).toBe(400);
  });

  it('records a link to a formal instruction without creating or changing one', async () => {
    const draft = await f.post('consultant', `/projects/${f.projectId}/instructions`, { instructionType: 'work_sequence', dueDate: '2027-01-15', title: 'Re-programme the slab pour', body: 'Pour on Friday after inspection.' });
    instructionId = draft.body.data.id as string;
    const linked = await f.post('consultant', `${meetings()}/${meetingId}/items`, { kind: 'decision', description: 'Formalised by instruction', linkedInstructionId: instructionId });
    expect(linked.status).toBe(201);
    expect(linked.body.data.linkedInstructionId).toBe(instructionId);
    expect((await f.get('consultant', `/projects/${f.projectId}/instructions/${instructionId}`)).body.data.status).toBe('draft');
    expect((await f.post('consultant', `${meetings()}/${meetingId}/items`, { kind: 'decision', description: 'Bad link', linkedInstructionId: '01a1bf74-25e8-7413-be40-0a6f844f049d' })).status).toBe(400);
  });

  it('lets the owner update their own action but not someone else\'s', async () => {
    const status = (who: string, item: string, to: string) => f.post(who, `${meetings()}/${meetingId}/items/${item}/status`, { status: to });
    expect((await status('contractor', consultantActionId, 'done')).status).toBe(403);
    const done = await status('contractor', contractorActionId, 'done');
    expect(done.status).toBe(200);
    expect(done.body.data).toMatchObject({ status: 'done', isOverdue: false });
    expect(done.body.data.completedAt).toBeTruthy();
    expect((await status('contractor', contractorActionId, 'done')).status).toBe(409);
    expect((await status('contractor', contractorActionId, 'open')).status).toBe(200);
  });

  it('lists outstanding actions across meetings, hiding internal meetings', async () => {
    await move('consultant', internalMeetingId, { to: 'held' });
    await f.post('consultant', `${meetings()}/${internalMeetingId}/items`, { kind: 'action', description: 'Internal follow-up', ownerUserId: f.ids['consultant'] });

    const open = await f.get('consultant', `/projects/${f.projectId}/meeting-actions`);
    expect(open.body.data).toHaveLength(3);
    const visibleToContractor = await f.get('contractor', `/projects/${f.projectId}/meeting-actions`);
    expect(visibleToContractor.body.data).toHaveLength(2);
    expect(visibleToContractor.body.data.find((a: { id: string }) => a.id === contractorActionId).isOverdue).toBe(true);
    const mineOnly = await f.get('consultant', `/projects/${f.projectId}/meeting-actions?ownerUserId=${f.ids['contractor']}`);
    expect(mineOnly.body.data).toHaveLength(1);
  });
});

describe('issuing minutes', () => {
  it('needs minutes before they can be issued', async () => {
    const created = await f.post('pm', meetings(), { meetingType: 'client', title: 'Client briefing', scheduledAt: '2026-12-05T09:00:00+03:00' });
    const id = created.body.data.id as string;
    await move('pm', id, { to: 'held' });
    expect((await move('pm', id, { to: 'minutes_issued' })).status).toBe(400);
    expect((await move('pm', id, { to: 'minutes_issued', minutes: 'Client approved the revised layout.' })).status).toBe(200);
  });

  it('edits only the version you read, and locks everything but actions once issued', async () => {
    const current = await f.get('pm', `${meetings()}/${meetingId}`);
    expect((await f.patch('pm', `${meetings()}/${meetingId}`, { expectedVersion: 99, agenda: 'Stale' })).status).toBe(409);
    const edited = await f.patch('pm', `${meetings()}/${meetingId}`, { expectedVersion: current.body.data.version, minutes: 'Final minutes: programme reviewed and slab pour moved.' });
    expect(edited.status).toBe(200);

    expect((await move('pm', meetingId, { to: 'minutes_issued', comment: 'Circulated to all' })).status).toBe(200);
    expect((await f.patch('pm', `${meetings()}/${meetingId}`, { expectedVersion: edited.body.data.version + 1, agenda: 'Too late' })).status).toBe(409);
    expect((await f.post('consultant', `${meetings()}/${meetingId}/items`, { kind: 'decision', description: 'Too late' })).status).toBe(409);
    expect((await move('pm', meetingId, { to: 'held' })).status).toBe(409);

    // The action owner can still finish their action after the minutes are issued.
    const done = await f.post('contractor', `${meetings()}/${meetingId}/items/${contractorActionId}/status`, { status: 'done' });
    expect(done.status).toBe(200);
  });
});
