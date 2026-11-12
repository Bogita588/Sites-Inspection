import { eq } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';
import { db } from '../../src/database/index.js';
import { auditLogs } from '../../src/database/schema/cross-cutting.js';
import { siteVisits } from '../../src/database/schema/site-operations.js';
import { buildFixture, type Fixture } from '../setup/fixture.js';

let fx: Fixture;
beforeAll(async () => {
  fx = await buildFixture();
});

const visits = () => `/projects/${fx.projectId}/site-visits`;
const emergency = (reason = 'The retaining wall has started to move after the rain') => ({ visitType: 'emergency', purpose: 'Urgent inspection of the retaining wall', emergencyReason: reason });

describe('requesting an emergency visit', () => {
  it('is open to every role on the project, with a reason', async () => {
    for (const who of ['pm', 'consultant', 'mce', 'cow', 'contractor', 'client']) {
      const response = await fx.post(who, visits(), emergency());
      expect(response.status, who).toBe(201);
      expect(response.body.data.visitType).toBe('emergency');
      expect(response.body.data.status).toBe('requested');
    }
  });

  it('keeps the reason, and audits it', async () => {
    const response = await fx.post('cow', visits(), emergency('A crack has opened across the Level 2 beam'));
    expect(response.body.data.emergencyReason).toBe('A crack has opened across the Level 2 beam');
    const [entry] = await db.select({ newValue: auditLogs.newValue }).from(auditLogs).where(eq(auditLogs.entityId, response.body.data.id));
    expect((entry!.newValue as { emergencyReason: string }).emergencyReason).toBe('A crack has opened across the Level 2 beam');
  });

  it('is refused without a reason, with a reason that is too short, or for someone outside the project', async () => {
    const missing = await fx.post('pm', visits(), { visitType: 'emergency', purpose: 'Urgent inspection' });
    expect(missing.status).toBe(400);
    expect(JSON.stringify(missing.body)).toContain('emergencyReason');
    expect((await fx.post('pm', visits(), emergency('too short'))).status).toBe(400);
    expect((await fx.post('pm', visits(), { visitType: 'routine', purpose: 'Routine check', emergencyReason: 'Not an emergency at all' })).status).toBe(400);
  });

  it('cannot be stored without a reason even if the service were bypassed', async () => {
    await expect(
      db.insert(siteVisits).values({ projectId: fx.projectId, reference: 'SV-BYPASS', visitType: 'emergency', purpose: 'x', requestedBy: fx.ids['pm']! }),
    ).rejects.toThrow();
  });
});

describe('who decides an emergency visit', () => {
  const request = async (who = 'contractor') => (await fx.post(who, visits(), emergency())).body.data.id as string;
  const decide = (who: string, id: string, decision = 'approve') => fx.post(who, `${visits()}/${id}/decision`, { decision, reason: 'Decided', attendeeUserIds: [fx.ids['consultant']] });

  it('is approved by the project manager of that project', async () => {
    const response = await decide('pm', await request());
    expect(response.status).toBe(200);
    expect(response.body.data.status).toBe('approved');
  });

  it('can be rejected by the project manager, with the reason recorded', async () => {
    const response = await decide('pm', await request('client'), 'reject');
    expect(response.status).toBe(200);
    expect(response.body.data.status).toBe('rejected');
    expect(response.body.data.decisionReason).toBe('Decided');
  });

  it('can also be approved by the main consultant engineer', async () => {
    expect((await decide('mce', await request())).status).toBe(200);
  });

  it('cannot be approved by the consultant, the clerk of works, the contractor or the client', async () => {
    const id = await request('cow');
    for (const who of ['consultant', 'cow', 'contractor', 'client']) {
      expect((await decide(who, id)).status, who).toBe(403);
    }
    const still = await fx.get('pm', `${visits()}/${id}`);
    expect(still.body.data.status).toBe('requested');
  });
});

describe('ordinary visits', () => {
  it('are opened by the project manager, and also by the main consultant engineer', async () => {
    const first = await fx.post('cow', visits(), { purpose: 'Routine check of the formwork' });
    expect(first.status).toBe(201);
    const byPm = await fx.post('pm', `${visits()}/${first.body.data.id}/decision`, { decision: 'approve', attendeeUserIds: [fx.ids['consultant']] });
    expect(byPm.status).toBe(200);
    expect(byPm.body.data.status).toBe('approved');
    const second = await fx.post('cow', visits(), { purpose: 'Routine check of the reinforcement' });
    expect((await fx.post('mce', `${visits()}/${second.body.data.id}/decision`, { decision: 'approve', attendeeUserIds: [] })).status).toBe(200);
  });

  it('cannot be opened by the consultant, the clerk of works, the contractor or the client', async () => {
    const requested = await fx.post('contractor', visits(), { purpose: 'Please look at the finished slab' });
    for (const who of ['consultant', 'cow', 'contractor', 'client']) {
      const response = await fx.post(who, `${visits()}/${requested.body.data.id}/decision`, { decision: 'approve', attendeeUserIds: [] });
      expect(response.status, who).toBe(403);
    }
  });

  it('can now be requested by the client as well', async () => {
    const response = await fx.post('client', visits(), { purpose: 'We would like to see progress on site' });
    expect(response.status).toBe(201);
  });

  it('can be cancelled by whoever could request them', async () => {
    const requested = await fx.post('client', visits(), { purpose: 'Visit we no longer need' });
    const cancelled = await fx.post('client', `${visits()}/${requested.body.data.id}/cancel`, { reason: 'Plans changed' });
    expect(cancelled.status).toBe(200);
    expect(cancelled.body.data.status).toBe('cancelled');
  });
});
