import { and, eq, sql } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';
import { db } from '../../src/database/index.js';
import { notifications } from '../../src/database/schema/notifications.js';
import { projectMembers } from '../../src/database/schema/projects.js';
import { withTransaction } from '../../src/database/transaction.js';
import { notifyInstruction } from '../../src/features/notifications/index.js';
import { buildFixture, type Fixture } from '../setup/fixture.js';

let f: Fixture;
let instructionId = '';

const instructionsPath = () => `/projects/${f.projectId}/instructions`;
const base = () => `${instructionsPath()}/${instructionId}`;
const move = (who: string, to: string, comment?: string) => f.post(who, `${base()}/transitions`, comment ? { to, comment } : { to });
const inbox = async (who: string) => (await f.get(who, '/me/notifications?limit=50')).body.data as { unreadCount: number; items: { id: string; event: string; entityId: string; title: string; body: string | null; readAt: string | null }[] };
const eventsFor = async (who: string) => (await inbox(who)).items.filter((item) => item.entityId === instructionId).map((item) => item.event).sort();
const draft = (who = 'consultant') => f.post(who, instructionsPath(), { instructionType: 'work_sequence', dueDate: '2027-01-15', title: 'Replace cracked lintel', body: 'Remove and replace the lintel above door D4.' });

beforeAll(async () => {
  f = await buildFixture();
});

describe('notifications: instruction events', () => {
  it('says nothing about a draft', async () => {
    instructionId = (await draft()).body.data.id as string;
    for (const who of ['pm', 'contractor', 'cow', 'client', 'consultant']) expect(await eventsFor(who)).toEqual([]);
  });

  it('tells the contractor and the project manager when it is issued, and nobody else (not the issuer, not the client)', async () => {
    expect((await move('consultant', 'issued')).status).toBe(200);
    expect(await eventsFor('contractor')).toEqual(['instruction.issued']);
    expect(await eventsFor('pm')).toEqual(['instruction.issued']);
    for (const who of ['consultant', 'cow', 'client']) expect(await eventsFor(who)).toEqual([]);
    const note = (await inbox('contractor')).items[0]!;
    expect(note.title).toMatch(/issued$/);
    expect(note.body).toBe('Replace cracked lintel');
  });

  it('says which project each notice is about: its name, its reference and the name used in its address', async () => {
    const note = (await inbox('contractor')).items[0]! as unknown as { projectId: string; projectName: string; projectReference: string; projectSlug: string };
    const project = (await f.get('contractor', `/projects/${f.projectId}`)).body.data as { name: string; reference: string; slug: string };
    expect(note.projectId).toBe(f.projectId);
    expect(note.projectName).toBe(project.name);
    expect(note.projectReference).toBe(project.reference);
    expect(note.projectSlug).toBe(project.slug);
  });

  it('tells the issuer and the project manager when the contractor acknowledges', async () => {
    await move('contractor', 'acknowledged');
    await move('contractor', 'in_progress');
    expect(await eventsFor('consultant')).toEqual(['instruction.acknowledged']);
    expect(await eventsFor('pm')).toEqual(['instruction.acknowledged', 'instruction.issued']);
    // The contractor is not told about their own action.
    expect(await eventsFor('contractor')).toEqual(['instruction.issued']);
  });

  it('carries a question to the issuer and the answer back to the contractor', async () => {
    await f.post('contractor', `${base()}/responses`, { kind: 'clarification_request', body: 'Which lintel type should be used?' });
    expect((await eventsFor('consultant')).includes('instruction.clarification_requested')).toBe(true);
    const question = (await inbox('consultant')).items.find((item) => item.event === 'instruction.clarification_requested')!;
    expect(question.body).toBe('Which lintel type should be used?');
    await f.post('consultant', `${base()}/responses`, { kind: 'clarification_reply', body: 'Use the precast type.' });
    expect((await eventsFor('contractor')).includes('instruction.clarification_replied')).toBe(true);
    // A plain progress response tells no one.
    const before = (await inbox('consultant')).items.length;
    await f.post('contractor', `${base()}/responses`, { kind: 'response', body: 'Started.' });
    expect((await inbox('consultant')).items.length).toBe(before);
  });

  it('sends submitted work to the clerk of works (not the project manager) when the project has one', async () => {
    await move('contractor', 'submitted_for_verification', 'Work done as instructed');
    expect(await eventsFor('cow')).toEqual(['instruction.submitted']);
    expect((await eventsFor('pm')).includes('instruction.submitted')).toBe(false);
    expect((await eventsFor('consultant')).includes('instruction.submitted')).toBe(true);
  });

  it('tells the contractor and the issuer when work is sent back, with the reason', async () => {
    expect((await move('cow', 'in_progress', 'Cracks remain at the left end.')).status).toBe(200);
    const sentBack = (await inbox('contractor')).items.find((item) => item.event === 'instruction.sent_back')!;
    expect(sentBack.body).toBe('Cracks remain at the left end.');
    expect((await eventsFor('consultant')).includes('instruction.sent_back')).toBe(true);
  });

  it('tells the contractor and the issuer when it is completed', async () => {
    await move('contractor', 'submitted_for_verification', 'Work done as instructed');
    expect((await move('pm', 'completed', 'Closed after the site check.')).status).toBe(200);
    expect((await eventsFor('contractor')).includes('instruction.completed')).toBe(true);
    expect((await eventsFor('consultant')).includes('instruction.completed')).toBe(true);
    expect((await eventsFor('pm')).includes('instruction.completed')).toBe(false);
  });

  it('tells the project manager and the issuer when work is verified on site', async () => {
    await withTransaction((tx) =>
      notifyInstruction(tx, {
        event: 'instruction.site_verified',
        actorUserId: f.ids['cow']!,
        projectId: f.projectId,
        instruction: { id: instructionId, reference: 'INS-9', title: 'x', assignedProjectOrganisationId: null, createdBy: f.ids['consultant']!, issuedBy: f.ids['consultant']! },
      }),
    );
    expect((await eventsFor('pm')).includes('instruction.site_verified')).toBe(true);
    expect((await eventsFor('consultant')).includes('instruction.site_verified')).toBe(true);
    expect((await eventsFor('cow')).includes('instruction.site_verified')).toBe(false);
  });

  it('announces a follow-up as a follow-up, and an edit with its reason', async () => {
    const earlier = instructionId;
    const follow = await f.post('consultant', instructionsPath(), { instructionType: 'work_sequence', dueDate: '2027-02-01', title: 'Follow up', body: 'Second look at the lintel.', followsInstructionId: earlier });
    expect(follow.status).toBe(201);
    instructionId = follow.body.data.id as string;
    await move('consultant', 'issued');
    expect(await eventsFor('contractor')).toEqual(['instruction.follow_up_issued']);
    const edited = await f.post('consultant', `${base()}/amendments`, { expectedVersion: follow.body.data.version + 1, reason: 'Date moved', dueDate: '2027-03-01' });
    expect(edited.status).toBe(200);
    expect((await eventsFor('contractor')).sort()).toEqual(['instruction.amended', 'instruction.follow_up_issued']);
  });

  it('tells a person once even when two rules name them', async () => {
    // The clerk of works issues it, so on submission they are both the verifier and the issuer: one message.
    instructionId = (await draft('cow')).body.data.id as string;
    expect((await move('cow', 'issued')).status).toBe(200);
    await move('contractor', 'acknowledged');
    await move('contractor', 'in_progress');
    await move('contractor', 'submitted_for_verification', 'Work done as instructed');
    expect(await eventsFor('cow')).toEqual(['instruction.acknowledged', 'instruction.submitted']);
  });

  it('writes nothing when the change rolls back', async () => {
    const countAll = async () => (await db.select({ count: sql<number>`count(*)::int` }).from(notifications))[0]!.count;
    const before = await countAll();
    await expect(
      withTransaction(async (tx) => {
        await notifyInstruction(tx, {
          event: 'instruction.issued',
          actorUserId: f.ids['consultant']!,
          projectId: f.projectId,
          instruction: { id: instructionId, reference: 'INS-X', title: 'x', assignedProjectOrganisationId: null, createdBy: f.ids['consultant']!, issuedBy: null },
        });
        throw new Error('rolled back');
      }),
    ).rejects.toThrow('rolled back');
    const after = await countAll();
    expect(after).toBe(before);
  });
});

describe('notifications: the inbox', () => {
  it('needs a signed-in person', async () => {
    const response = await f.get('nobody', '/me/notifications').catch(() => null);
    expect(response === null || response.status === 401).toBe(true);
  });

  it('shows a person only their own, newest first, with the unread count', async () => {
    const mine = await inbox('contractor');
    expect(mine.unreadCount).toBeGreaterThan(0);
    expect(mine.items.length).toBe(mine.unreadCount);
    const times = mine.items.map((item) => item.readAt);
    expect(times.every((t) => t === null)).toBe(true);
    const clientInbox = await inbox('client');
    expect(clientInbox.items).toEqual([]);
    expect(clientInbox.unreadCount).toBe(0);
  });

  it('marks one read, refuses someone else\'s, and marks all read', async () => {
    const mine = await inbox('contractor');
    const first = mine.items[0]!;
    expect((await f.post('contractor', `/me/notifications/${first.id}/read`)).status).toBe(200);
    expect((await inbox('contractor')).unreadCount).toBe(mine.unreadCount - 1);
    // Someone else's notification looks like one that does not exist.
    expect((await f.post('pm', `/me/notifications/${first.id}/read`)).status).toBe(404);
    expect((await inbox('contractor')).unreadCount).toBe(mine.unreadCount - 1);
    const all = await f.post('contractor', '/me/notifications/read-all');
    expect(all.status).toBe(200);
    expect((await inbox('contractor')).unreadCount).toBe(0);
    expect((await f.get('contractor', '/me/notifications?unreadOnly=true')).body.data.items).toEqual([]);
    // The other person's are untouched.
    expect((await inbox('pm')).unreadCount).toBeGreaterThan(0);
  });

  it('stops showing a project\'s notifications to someone who has left it', async () => {
    expect((await inbox('pm')).items.length).toBeGreaterThan(0);
    await db
      .update(projectMembers)
      .set({ status: 'ended', endedAt: new Date() })
      .where(and(eq(projectMembers.userId, f.ids['pm']!), eq(projectMembers.projectId, f.projectId)));
    const after = await inbox('pm');
    expect(after.items).toEqual([]);
    expect(after.unreadCount).toBe(0);
  });
});
