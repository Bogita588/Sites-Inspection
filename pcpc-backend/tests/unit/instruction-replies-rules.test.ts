import { describe, expect, it } from 'vitest';
import { replyStatus, routeReply, type Member } from '../../src/features/instruction-replies/instruction-replies.rules.js';

const members: Member[] = [
  { userId: 'pm', role: 'project_manager', disciplineKey: null },
  { userId: 'arch', role: 'consultant', disciplineKey: 'architecture' },
  { userId: 'eng', role: 'consultant', disciplineKey: 'civil_structural' },
  { userId: 'qs', role: 'consultant', disciplineKey: 'quantity_surveying' },
  { userId: 'cow', role: 'clerk_of_works', disciplineKey: null },
  { userId: 'contractor', role: 'contractor_representative', disciplineKey: null },
  { userId: 'client', role: 'client_representative', disciplineKey: null },
];
const ids = (list: { userId: string }[]) => list.map((entry) => entry.userId).sort();

describe('who a reply is directed to', () => {
  it('sends a design question to the drafter and the discipline of the instruction', () => {
    expect(ids(routeReply('revision', { drafterId: 'cow', instructionDisciplineKey: 'architecture', members }))).toEqual(['arch', 'cow']);
    expect(ids(routeReply('information', { drafterId: 'eng', instructionDisciplineKey: 'architecture', members }))).toEqual(['arch', 'eng']);
  });

  it('sends a cost change to the quantity surveyor, who must agree, and the project manager, who does not have to', () => {
    const reviewers = routeReply('cost_change', { drafterId: 'arch', instructionDisciplineKey: 'architecture', members });
    expect(ids(reviewers)).toEqual(['pm', 'qs']);
    expect(reviewers.find((entry) => entry.userId === 'qs')?.required).toBe(true);
    expect(reviewers.find((entry) => entry.userId === 'pm')?.required).toBe(false);
  });

  it('sends a request for more time to the project manager and the drafter', () => {
    expect(ids(routeReply('time_change', { drafterId: 'arch', instructionDisciplineKey: null, members }))).toEqual(['arch', 'pm']);
  });

  it('never directs a reply to the contractor or the client, and falls back to the project manager when nobody else fits', () => {
    expect(ids(routeReply('revision', { drafterId: 'client', instructionDisciplineKey: null, members }))).toEqual(['pm']);
    expect(ids(routeReply('cost_change', { drafterId: 'contractor', instructionDisciplineKey: null, members: members.filter((entry) => entry.userId !== 'qs') }))).toEqual(['pm']);
  });

  it('asks the project manager alone for a cost change when the project has no quantity surveyor', () => {
    const reviewers = routeReply('cost_change', { drafterId: 'arch', instructionDisciplineKey: null, members: members.filter((entry) => entry.userId !== 'qs') });
    expect(reviewers).toEqual([{ userId: 'pm', required: false }]);
  });
});

describe('where a reply stands', () => {
  it('waits while nobody has answered', () => {
    expect(replyStatus([{ required: false, decision: null }])).toBe('pending');
    expect(replyStatus([])).toBe('pending');
  });

  it('is accepted by the first acceptance when nobody is required', () => {
    expect(replyStatus([{ required: false, decision: 'accepted' }, { required: false, decision: null }])).toBe('accepted');
  });

  it('is not accepted until every required reviewer has accepted, whoever else has', () => {
    expect(replyStatus([{ required: true, decision: null }, { required: false, decision: 'accepted' }])).toBe('pending');
    expect(replyStatus([{ required: true, decision: 'accepted' }, { required: false, decision: 'accepted' }])).toBe('accepted');
  });

  it('stands as declined, or as needing more information, whatever else was accepted', () => {
    expect(replyStatus([{ required: false, decision: 'accepted' }, { required: false, decision: 'declined' }])).toBe('declined');
    expect(replyStatus([{ required: true, decision: 'accepted' }, { required: false, decision: 'needs_info' }])).toBe('needs_info');
  });
});
