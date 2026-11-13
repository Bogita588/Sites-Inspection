import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { InstructionsView } from '@/components/inspection/InstructionsView';
import { ObservationsView } from '@/components/inspection/ObservationsView';
import { buildPersona } from '@/lib/persona';
import type { Membership, ProjectDetail, Session, Visibility } from '@/types/api';
import type { Observation, SiteInstruction } from '@/types/view';

vi.mock('@/lib/toast', () => ({ useToast: () => ({ error: vi.fn(), success: vi.fn(), info: vi.fn() }) }));
vi.mock('@/components/inspection/InstructionEvidence', () => ({ InstructionEvidence: () => null }));
vi.setConfig({ testTimeout: 30_000 });

const project = { id: 'p', reference: 'PRJ-1', name: 'Office block', organisations: [] } as unknown as ProjectDetail;

/** A person on the client's side (the client, or the clerk of works), or the contractor, who may only read. */
const persona = (organisationRole: 'client' | 'contractor') => {
  const session: Session = {
    user: { userId: 'u', organisationId: 'o', email: 'a@x.test', fullName: 'A Person' },
    access: { systemRoles: [], systemPermissions: [], memberships: [{ projectId: 'p', role: 'x', organisationRole, permissions: ['instruction:view', 'site_visit:view'] } as Membership] },
  };
  return buildPersona(session, 'p');
};

const person = { userId: 'u2', fullName: 'Consultant Otieno', role: 'consultant' };
const instruction = (reference: string, visibility: Visibility) =>
  ({ id: reference, projectId: 'p', reference, title: `Title of ${reference}`, body: 'Do the work', priority: 'medium', status: 'issued', dueDate: '2026-12-01', visibility, instructionType: 'work_sequence', affectsBoq: false, createdBy: person, createdAt: '2026-11-01T08:00:00Z', version: 1 }) as unknown as SiteInstruction;
const observation = (reference: string, visibility: Visibility) =>
  ({ id: reference, projectId: 'p', reference, description: `Note ${reference}`, visibility, recordedBy: person, recordedAt: '2026-11-01T08:00:00Z', version: 1 }) as unknown as Observation;

describe('what the client side sees on the Instructions screen', () => {
  it.each(['client', 'contractor'] as const)('is every instruction the server sent a %s-side person, including those shared with all parties', (side) => {
    expect(persona(side).portal).toBe(side);
    render(
      <InstructionsView
        project={project}
        instructions={[instruction('INS-0001', 'all_parties'), instruction('INS-0002', 'client'), instruction('INS-0003', 'contractor')]}
        siteVisits={[]}
        observations={[]}
        disciplines={[]}
        activePersona={persona(side)}
        onCreateInstruction={vi.fn()}
        onAmendInstruction={vi.fn()}
        onTransitionInstruction={vi.fn()}
        onAddResponse={vi.fn()}
      />,
    );
    for (const reference of ['INS-0001', 'INS-0002', 'INS-0003']) expect(screen.getAllByText(reference).length, reference).toBeGreaterThan(0);
  });
});

describe('what the client side sees on the Observations screen', () => {
  it.each(['client', 'contractor'] as const)('is every observation the server sent a %s-side person, including those shared with all parties', (side) => {
    render(
      <ObservationsView
        project={project}
        observations={[observation('OBS-0001', 'all_parties'), observation('OBS-0002', 'client'), observation('OBS-0003', 'contractor')]}
        siteVisits={[]}
        disciplines={[]}
        activePersona={persona(side)}
        onCreateObservation={vi.fn()}
      />,
    );
    for (const reference of ['OBS-0001', 'OBS-0002', 'OBS-0003']) expect(screen.getAllByText(reference).length, reference).toBeGreaterThan(0);
  });
});
