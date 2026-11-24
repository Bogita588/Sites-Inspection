import { beforeAll, describe, expect, it } from 'vitest';
import { buildFixture, type Fixture } from '../setup/fixture.js';

let f: Fixture;
let instructionId = '';

const base = () => `/projects/${f.projectId}/instructions/${instructionId}`;
const respond = (who: string, kind: string, body: string) => f.post(who, `${base()}/responses`, { kind, body });

beforeAll(async () => {
  f = await buildFixture();
  const draft = await f.post('consultant', `/projects/${f.projectId}/instructions`, { instructionType: 'work_sequence', dueDate: '2027-01-15', title: 'Replace cracked lintel', body: 'Remove and replace the lintel above door D4.' });
  instructionId = draft.body.data.id as string;
});

describe('instruction responses', () => {
  it('does not accept responses while the instruction is a draft, and keeps the draft hidden', async () => {
    expect((await respond('consultant', 'clarification_reply', 'Early note')).status).toBe(409);
    expect((await respond('contractor', 'response', 'Seen')).status).toBe(404);
  });

  it('lets the contractor respond and ask for clarification, and consultants reply', async () => {
    await f.post('consultant', `${base()}/transitions`, { to: 'issued' });
    expect((await respond('contractor', 'response', 'We will start on Monday.')).status).toBe(201);
    expect((await respond('contractor', 'clarification_request', 'Which lintel type should be used?')).status).toBe(201);
    const reply = await respond('consultant', 'clarification_reply', 'Use the precast type from drawing S-104.');
    expect(reply.status).toBe(201);
    expect(reply.body.data.authorUserId).toBe(f.ids['consultant']);
  });

  it('keeps each side to its own kind of message', async () => {
    expect((await respond('contractor', 'clarification_reply', 'Pretending to be the engineer')).status).toBe(403);
    expect((await respond('consultant', 'response', 'Pretending to be the contractor')).status).toBe(403);
    // Every party can read an instruction by default, but only the contractor responds.
    expect((await respond('client', 'response', 'Hello')).status).toBe(403);
  });

  it('lists the conversation in order for people who can see the instruction', async () => {
    const list = await f.get('contractor', `${base()}/responses`);
    expect(list.status).toBe(200);
    expect((list.body.data as { kind: string }[]).map((r) => r.kind)).toEqual(['response', 'clarification_request', 'clarification_reply']);
    expect((await f.get('client', `${base()}/responses`)).status).toBe(200);
  });

  it('shows an instruction and its conversation to every party, the client included, who only read it', async () => {
    const made = await f.post('consultant', `/projects/${f.projectId}/instructions`, { instructionType: 'work_sequence', dueDate: '2027-01-15', title: 'A note between the parties', body: 'Whatever an older device sends as an audience is ignored.', visibility: 'contractor' });
    await f.post('consultant', `/projects/${f.projectId}/instructions/${made.body.data.id}/transitions`, { to: 'issued' });
    expect((await f.get('client', `/projects/${f.projectId}/instructions/${made.body.data.id}/responses`)).status).toBe(200);
    expect((await f.get('contractor', `/projects/${f.projectId}/instructions/${made.body.data.id}/responses`)).status).toBe(200);
  });

  it('never changes the issued instruction, and shows up in its history', async () => {
    const instruction = await f.get('contractor', base());
    expect(instruction.body.data).toMatchObject({ body: 'Remove and replace the lintel above door D4.', status: 'issued' });
    const history = await f.get('contractor', `${base()}/history`);
    const actions = (history.body.data as { action: string }[]).map((e) => e.action);
    expect(actions.filter((a) => a === 'instruction.response_added')).toHaveLength(3);
  });

  it('stops accepting responses once the instruction is withdrawn', async () => {
    await f.post('consultant', `${base()}/transitions`, { to: 'withdrawn', comment: 'Issued by mistake' });
    expect((await respond('contractor', 'response', 'Too late')).status).toBe(409);
  });
});
