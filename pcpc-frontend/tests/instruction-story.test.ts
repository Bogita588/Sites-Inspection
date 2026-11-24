import { describe, expect, it } from 'vitest';

import { historyTitle, nextStep } from '@/lib/instruction-story';
import type { InstructionRights } from '@/lib/instruction-waiting';

const none: InstructionRights = { issue: false, acknowledge: false, respond: false, verifySite: false, verify: false };

describe('what happens next', () => {
  it('is the contractor\'s turn to acknowledge an issued instruction, and everyone else waits', () => {
    expect(nextStep('issued', { ...none, acknowledge: true }).tone).toBe('you');
    expect(nextStep('issued', none)).toMatchObject({ tone: 'waiting', headline: 'Waiting for the contractor to acknowledge it' });
  });

  it('is the clerk of works\' turn to check an acknowledged instruction, and the contractor has nothing to press', () => {
    expect(nextStep('acknowledged', { ...none, verifySite: true })).toMatchObject({ tone: 'you', headline: 'Your turn: check the work on site' });
    expect(nextStep('acknowledged', { ...none, respond: true, acknowledge: true }).tone).toBe('waiting');
    expect(nextStep('acknowledged', { ...none, verify: true }).headline).toMatch(/waiting for the clerk of works/i);
  });

  it('is the project manager\'s turn to close what was verified on site', () => {
    expect(nextStep('site_verified', { ...none, verify: true })).toMatchObject({ tone: 'you', headline: 'Your turn: verify and close it' });
    expect(nextStep('site_verified', none).tone).toBe('waiting');
  });

  it('is nothing more for closed and withdrawn instructions', () => {
    expect(nextStep('completed', none).tone).toBe('done');
    expect(nextStep('withdrawn', { ...none, verify: true }).tone).toBe('done');
  });
});

describe('what happened, in plain words', () => {
  it('names every step of the new process', () => {
    expect(historyTitle({ action: 'instruction.followup_recorded' })).toBe('Checked at a site visit');
    expect(historyTitle({ action: 'instruction.reply_added' })).toBe('Contractor reply');
    expect(historyTitle({ action: 'instruction.reply_decided' })).toBe('Reply answered');
    expect(historyTitle({ action: 'instruction.site_verified' })).toBe('Checked on site and verified');
  });

  it('reads work going back to the contractor as that, not as another acknowledgement', () => {
    expect(historyTitle({ action: 'instruction.acknowledged', previousStatus: 'site_verified' })).toBe('Sent back to the contractor');
    expect(historyTitle({ action: 'instruction.acknowledged', previousStatus: 'issued' })).toBe('Acknowledged by the contractor');
  });

  it('never shows a raw action name', () => {
    expect(historyTitle({ action: 'instruction.something_new' })).toBe('Something new');
  });
});
