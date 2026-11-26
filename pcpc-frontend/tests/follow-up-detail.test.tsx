import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { ObservationInline, SuggestionInline } from '@/components/sim/FollowUpDetail';
import type { Observation, Suggestion } from '@/types/view';

const push = vi.hoisted(() => vi.fn());
const decide = vi.hoisted(() => vi.fn(async () => undefined));
const direct = vi.hoisted(() => vi.fn(async () => undefined));
const rights = vi.hoisted(() => ({ allowed: new Set<string>() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));
vi.mock('next/link', () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));
vi.mock('@/lib/session', () => ({ useSession: () => ({ session: { user: { userId: 'pm' } } }) }));
vi.mock('@/lib/portal', () => ({ canDo: (_s: unknown, permission: string) => rights.allowed.has(permission), defaultDisciplineId: () => undefined }));
vi.mock('@/lib/project-route', () => ({ useProjectPath: () => (path: string) => `/projects/p${path}` }));
vi.mock('@/lib/queries', () => ({ useAttachments: () => ({ data: [{ id: 'f1' }] }), useMembers: () => ({ data: [{ userId: 'a1', fullName: 'Arch. Wanjiru', role: 'consultant', status: 'active' }, { userId: 'q1', fullName: 'Not a consultant', role: 'clerk_of_works', status: 'active' }] }), useAddResponse: () => ({}), useTransitionInstruction: () => ({}) }));
vi.mock('@/lib/suggestions', () => ({ useSuggestionActions: () => ({ decide, direct }) }));
vi.mock('@/lib/inspection-data', () => ({ useInspectionData: () => ({ isPending: true, disciplines: [], instructions: [] }), useInstructionDetail: () => undefined }));
vi.mock('@/lib/persona', () => ({ usePersona: () => undefined }));
vi.mock('@/lib/record', () => ({ useRecordActions: () => ({}) }));
vi.mock('@/lib/use-save', () => ({ useSave: () => async (work: () => Promise<void>) => work() }));
vi.mock('@/components/sim/SimEntries', () => ({ EntryFiles: ({ files }: { files: unknown[] }) => <div>{`${files.length} file shown`}</div> }));
vi.mock('@/components/ui/AddPhotos', () => ({ AddPhotos: () => <div>add photos</div> }));
vi.mock('@/components/sim/AuthorTag', () => ({ AuthorTag: () => <div>author</div> }));

const person = { userId: 'u1', fullName: 'Brian Bogita', role: 'client_representative' };
const suggestion = (over: Partial<Suggestion> = {}): Suggestion => ({ id: 's1', projectId: 'p', reference: 'SUG-0001', description: 'Add white paint', status: 'submitted', recordedBy: person, recordedAt: '2026-11-25T08:00:00Z', version: 1, ...over }) as Suggestion;
const observation: Observation = { id: 'o1', projectId: 'p', reference: 'OBS-0001', description: 'Honeycombing on the east column', siteVisitId: 'v1', siteVisitReference: 'SV-0001', visibility: 'all_parties', recordedBy: person, recordedAt: '2026-11-25T07:00:00Z', version: 1 } as Observation;

describe('a suggestion opened in place', () => {
  it('shows what was asked and its photographs, and lets the project manager close it with a reason, right there', async () => {
    rights.allowed = new Set(['suggestion:decide']);
    decide.mockClear();
    const user = userEvent.setup({ delay: null });
    render(<SuggestionInline projectId="p" suggestion={suggestion()} />);
    expect(screen.getByText('Add white paint')).toBeInTheDocument();
    expect(screen.getByText('1 file shown')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Close, no instruction' }));
    await user.click(screen.getByRole('button', { name: 'Close it' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Say why no instruction will be written.');
    expect(decide).not.toHaveBeenCalled();
    await user.type(screen.getByLabelText('Reason *'), 'Not in the budget');
    await user.click(screen.getByRole('button', { name: 'Close it' }));
    expect(decide).toHaveBeenCalledWith('s1', 'declined', 'Not in the budget');
  });

  it('offers a person who may not decide no decision, and a decided one shows who decided and why', () => {
    rights.allowed = new Set();
    render(<SuggestionInline projectId="p" suggestion={suggestion({ status: 'declined', decisionReason: 'Not in the budget', decidedBy: { userId: 'pm', fullName: 'Eng. Otieno', role: 'project_manager' }, decidedAt: '2026-11-25T09:00:00Z' })} />);
    expect(screen.queryByRole('button', { name: 'Approve' })).toBeNull();
    expect(screen.getByText(/by Eng. Otieno/)).toBeInTheDocument();
    expect(screen.getByText('Not in the budget')).toBeInTheDocument();
  });

  it('offers the instruction to those who write them, once the suggestion is approved', async () => {
    rights.allowed = new Set(['instruction:create']);
    push.mockClear();
    const user = userEvent.setup({ delay: null });
    render(<SuggestionInline projectId="p" suggestion={suggestion({ status: 'accepted' })} />);
    await user.click(screen.getByRole('button', { name: 'Write instruction from this suggestion' }));
    expect(push).toHaveBeenCalledWith('/projects/p/sim/instructions?suggestion=s1');
  });
});

describe('an observation opened in place', () => {
  it('shows what was seen with its photographs, and the way to write the instruction it calls for', async () => {
    rights.allowed = new Set(['instruction:create']);
    push.mockClear();
    const user = userEvent.setup({ delay: null });
    render(<ObservationInline projectId="p" observation={observation} />);
    expect(screen.getByText('Honeycombing on the east column')).toBeInTheDocument();
    expect(screen.getByText('1 file shown')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open inspection SV-0001' })).toHaveAttribute('href', '/projects/p/sim/v1');
    await user.click(screen.getByRole('button', { name: 'Write an instruction from this' }));
    expect(push).toHaveBeenCalledWith('/projects/p/sim/instructions?observation=o1');
  });

  it('says which instruction it led to, and offers no second one', () => {
    rights.allowed = new Set(['instruction:create']);
    render(<ObservationInline projectId="p" observation={observation} instructionReference="INS-0004" />);
    expect(screen.getByText('Led to instruction INS-0004.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Write an instruction from this' })).toBeNull();
  });
});

describe('an approved suggestion is directed to a consultant', () => {
  it('lets the project manager approve and name a consultant in the same step', async () => {
    rights.allowed = new Set(['suggestion:decide']);
    decide.mockClear();
    const user = userEvent.setup({ delay: null });
    render(<SuggestionInline projectId="p" suggestion={suggestion()} />);
    await user.click(screen.getByRole('button', { name: 'Approve' }));
    expect(screen.getByRole('option', { name: 'Arch. Wanjiru' })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: 'Not a consultant' })).not.toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText('Who writes the instruction'), 'a1');
    await user.click(screen.getByRole('button', { name: 'Approve' }));
    expect(decide).toHaveBeenCalledWith('s1', 'accepted', '', 'a1');
  });

  it('says who writes it, and lets the project manager change that until it is written', async () => {
    rights.allowed = new Set(['suggestion:decide']);
    direct.mockClear();
    const user = userEvent.setup({ delay: null });
    const { rerender } = render(<SuggestionInline projectId="p" suggestion={suggestion({ status: 'accepted', writer: { userId: 'a1', fullName: 'Arch. Wanjiru', role: 'consultant' } })} />);
    expect(screen.getByText('Directed to Arch. Wanjiru to write the instruction.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Change who writes it' }));
    await user.selectOptions(screen.getByLabelText('Consultant'), '');
    expect(direct).toHaveBeenCalledWith('s1', null);
    rerender(<SuggestionInline projectId="p" suggestion={suggestion({ status: 'accepted' })} instructionReference="INS-0007" />);
    expect(screen.getByText('Instruction INS-0007 was written from it.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /direct to a consultant|change who writes it/i })).not.toBeInTheDocument();
  });

  it('says the project manager writes it when nobody was named', () => {
    rights.allowed = new Set(['instruction:create']);
    render(<SuggestionInline projectId="p" suggestion={suggestion({ status: 'accepted' })} />);
    expect(screen.getByText('The project manager writes the instruction.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Write instruction from this suggestion' })).toBeInTheDocument();
  });
});
