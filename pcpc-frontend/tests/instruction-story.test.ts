import { describe, expect, it } from 'vitest';

import { historyTitle, nextStep } from '@/lib/instruction-story';
import type { InstructionRights } from '@/lib/instruction-waiting';

const none: InstructionRights = { issue: false, respond: false, verifySite: false, verify: false };

describe('what happens next', () => {
  it('is the contractor\'s turn to answer an issued instruction, then to report the work done', () => {
    expect(nextStep('issued', { ...none, respond: true })).toMatchObject({ tone: 'you', headline: 'Your turn: answer the instruction' });
    expect(nextStep('acknowledged', { ...none, respond: true })).toMatchObject({ tone: 'you', headline: 'Your turn: do the work and report it' });
    expect(nextStep('issued', none)).toMatchObject({ tone: 'waiting', headline: 'Issued. The work will be checked at the next site visit' });
    expect(nextStep('issued', { ...none, verifySite: true })).toMatchObject({ tone: 'you', headline: 'Your turn: check the work on site' });
  });

  it('is the clerk of works\' turn to check an issued instruction', () => {
    expect(nextStep('issued', { ...none, verifySite: true })).toMatchObject({ tone: 'you', headline: 'Your turn: check the work on site' });
    expect(nextStep('issued', { ...none, verify: true }).headline).toMatch(/waiting for the clerk of works/i);
  });

  it('is the project manager\'s turn to close what was verified on site', () => {
    expect(nextStep('site_verified', { ...none, verify: true })).toMatchObject({ tone: 'you', headline: 'Your turn: verify and close it' });
    expect(nextStep('site_verified', none).tone).toBe('waiting');
  });

  it('puts the ball with the writer after a question or a decline, and with nobody else', () => {
    expect(nextStep('issued', none, { kind: 'decline', mine: true })).toMatchObject({ tone: 'you', headline: 'Your turn: the contractor declined' });
    expect(nextStep('issued', none, { kind: 'clarification_request', mine: true })).toMatchObject({ tone: 'you' });
    expect(nextStep('issued', { ...none, respond: true }, { kind: 'decline', mine: false })).toMatchObject({ tone: 'waiting', headline: 'You declined. Waiting for PLENG' });
    expect(nextStep('issued', none, { kind: 'clarification_request', mine: false }).tone).toBe('waiting');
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
    expect(historyTitle({ action: 'instruction.acknowledged', previousStatus: 'issued' })).toBe('Acknowledged by the contractor (earlier process)');
  });

  it('never shows a raw action name', () => {
    expect(historyTitle({ action: 'instruction.something_new' })).toBe('Something new');
  });
});
