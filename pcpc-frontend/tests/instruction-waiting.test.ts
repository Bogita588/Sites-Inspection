import { describe, expect, it } from 'vitest';

import { waitingForYou, type InstructionRights } from '@/lib/instruction-waiting';

const none: InstructionRights = { issue: false, respond: false, verifySite: false, verify: false };

describe('what is waiting on a person for an instruction', () => {
  it('is for the contractor to answer an issued instruction, then to do the work and report it', () => {
    const contractor = { ...none, respond: true };
    expect(waitingForYou('issued', contractor)).toBe('Answer the instruction');
    expect(waitingForYou('acknowledged', contractor)).toBe('Do the work and report it');
    expect(waitingForYou('reopened', contractor)).toBe('Do the work and report it');
    expect(waitingForYou('in_progress', contractor)).toBe('Do the work and report it');
    expect(waitingForYou('submitted_for_verification', contractor)).toBeNull();
  });

  it('is for the consultant who wrote it to verify and close finished work', () => {
    expect(waitingForYou('site_verified', { ...none, verify: true })).toBe('Verify and close it');
  });

  it('is for the clerk of works to verify finished work on site, and for the project manager to verify and close it', () => {
    expect(waitingForYou('acknowledged', { ...none, verifySite: true })).toBe('Check the work on site');
    expect(waitingForYou('submitted_for_verification', { ...none, verifySite: true })).toBe('Check the work on site');
    expect(waitingForYou('site_verified', { ...none, verify: true })).toBe('Verify and close it');
    expect(waitingForYou('acknowledged', { ...none, verify: true })).toBe('Verify and close it');
    expect(waitingForYou('submitted_for_verification', { ...none, verify: true })).toBe('Verify and close it');
  });

  it('is for whoever may issue to issue a draft', () => {
    expect(waitingForYou('draft', { ...none, issue: true })).toBe('Issue it');
  });

  it('is nothing for someone who only reads, or whose step is not now', () => {
    expect(waitingForYou('issued', none)).toBeNull();
    expect(waitingForYou('draft', none)).toBeNull();
    expect(waitingForYou('completed', { ...none, respond: true, verify: true })).toBeNull();
  });
});
