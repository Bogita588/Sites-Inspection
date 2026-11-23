import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { EmailLinkPage } from '@/components/links/EmailLinkPage';
import type { ApiLinkView } from '@/types/api';

import { expectNoAxeViolations } from './axe';

const state = vi.hoisted(() => ({ link: {} as Record<string, unknown>, ask: {} as Record<string, unknown>, mutate: vi.fn(), refetch: vi.fn() }));
vi.mock('@/components/links/LinkActions', () => ({ LinkActions: () => <div>actions go here</div> }));
vi.mock('@/lib/email-links', () => ({
  useEmailLink: () => ({ ...state.link, refetch: state.refetch }),
  useRequestNewLink: () => ({ isPending: false, isSuccess: false, isError: false, ...state.ask, mutate: state.mutate }),
}));

const valid: ApiLinkView = {
  state: 'valid',
  contactName: 'Collins Ogola',
  project: { name: 'Msingi Library', reference: 'PRJ-0007' },
  instruction: { id: 'i1', reference: 'INS-0001', title: 'Replace cracked lintel', body: 'Remove and replace the lintel over window W3.\nSketch attached.', status: 'issued', statusLabel: 'Issued', typeLabel: 'Technical direction', dueDate: '2027-01-15', isOverdue: false, issuedAt: '2026-11-20T08:00:00Z', issuedByName: 'Samuel Langat', linkEndsOn: null },
  files: [
    { id: 'f1', filename: 'sketch-1.png', mimeType: 'image/png', sizeBytes: 52_000, images: { thumbUrl: 'https://files.test/t.png' }, downloadUrl: 'https://files.test/sketch-1.png' },
    { id: 'f2', filename: 'spec.pdf', mimeType: 'application/pdf', sizeBytes: 2_500_000, images: null, downloadUrl: 'https://files.test/spec.pdf' },
  ],
  acknowledgedBy: null,
  conversation: [],
  actions: { available: [], blockedReason: null },
};
const show = (data: ApiLinkView) => { state.link = { isPending: false, isError: false, data }; };

beforeEach(() => {
  state.link = {};
  state.ask = {};
  state.mutate.mockReset();
  state.refetch.mockReset();
});

describe('the page an email link opens', () => {
  it('says when PLENG wrote something down for the contractor, how it was said, and when', () => {
    show({
      ...valid,
      acknowledgedBy: { name: 'Collins Ogola', at: '2026-11-23T10:20:00Z', recordedByName: 'Eng. Kariuki', recordedMethod: 'phone_call', happenedAt: '2026-11-23T10:15:00Z' },
      conversation: [{ id: 'm1', kind: 'response', body: 'Half done.', authorName: 'Collins Ogola', at: '2026-11-23T11:00:00Z', fromYou: true, recordedByName: 'Eng. Kariuki', recordedMethod: 'whatsapp', happenedAt: '2026-11-23T10:55:00Z' }],
    });
    render(<EmailLinkPage token="t" />);
    expect(screen.getByText(/Recorded by Eng\. Kariuki after a phone call/)).toBeInTheDocument();
    expect(screen.getByText(/Recorded by Eng\. Kariuki after a WhatsApp message/)).toBeInTheDocument();
  });

  it('offers the whole instruction as a PDF, through the same link', () => {
    show(valid);
    render(<EmailLinkPage token="abc_DEF-123" />);
    expect(screen.getByRole('link', { name: 'Download the instruction (PDF)' })).toHaveAttribute('href', '/api/v1/links/abc_DEF-123/pdf');
  });

  it('shows the instruction, who it was opened for, the sketches and files, and says it is read-only', async () => {
    show(valid);
    const { container } = render(<EmailLinkPage token="t" />);
    expect(screen.getByRole('heading', { name: 'INS-0001: Replace cracked lintel' })).toBeInTheDocument();
    expect(screen.getByText('Opened for Collins Ogola')).toBeInTheDocument();
    expect(screen.getByText('Status: Issued')).toBeInTheDocument();
    expect(screen.getByText(/Remove and replace the lintel/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open sketch-1.png' })).toHaveAttribute('href', 'https://files.test/sketch-1.png');
    expect(screen.getByRole('link', { name: 'Open spec.pdf' })).toHaveAttribute('target', '_blank');
    expect(screen.getByText('2.4 MB')).toBeInTheDocument();
    expect(screen.getByText(/The link is for you alone/)).toBeInTheDocument();
    await expectNoAxeViolations(container);
  });

  it('says Overdue in words, and when a closed instruction\'s link will stop', () => {
    show({ ...valid, instruction: { ...valid.instruction, isOverdue: true, linkEndsOn: '2027-03-01' } } as ApiLinkView);
    render(<EmailLinkPage token="t" />);
    expect(screen.getByText(/Overdue/)).toBeInTheDocument();
    expect(screen.getByText(/This instruction is closed. You can read it with this link until/)).toBeInTheDocument();
  });

  it('says who acknowledged it, and shows the questions and replies with who wrote them', () => {
    show({ ...valid, acknowledgedBy: { name: 'Amina Yusuf', at: '2026-11-21T10:30:00Z' }, conversation: [
      { id: 'm1', kind: 'clarification_request', body: 'Which window is W3?', authorName: 'Collins Ogola', at: '2026-11-21T11:00:00Z', fromYou: true },
      { id: 'm2', kind: 'clarification_reply', body: 'The north window.', authorName: 'Samuel Langat', at: '2026-11-21T12:00:00Z', fromYou: false },
    ] } as ApiLinkView);
    render(<EmailLinkPage token="t" />);
    expect(screen.getByText(/Acknowledged by Amina Yusuf on/)).toBeInTheDocument();
    expect(screen.getByText(/^You · Question ·/)).toBeInTheDocument();
    expect(screen.getByText(/^Samuel Langat · Answer ·/)).toBeInTheDocument();
    expect(screen.getByText('actions go here')).toBeInTheDocument();
  });

  it('says plainly when nothing is attached', () => {
    show({ ...valid, files: [] } as ApiLinkView);
    render(<EmailLinkPage token="t" />);
    expect(screen.getByText('Nothing attached.')).toBeInTheDocument();
  });

  it('says why a link no longer works, and asks the project manager for a new one', async () => {
    show({ state: 'expired', projectName: 'Msingi Library' });
    const { container, unmount } = render(<EmailLinkPage token="t" />);
    expect(screen.getByRole('heading', { name: 'This link has expired' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Send me a new one' }));
    expect(state.mutate).toHaveBeenCalled();
    await expectNoAxeViolations(container);
    unmount();

    show({ state: 'revoked', projectName: 'Msingi Library' });
    render(<EmailLinkPage token="t" />);
    expect(screen.getByRole('heading', { name: 'This link was withdrawn' })).toBeInTheDocument();
  });

  it('thanks the person once they have asked, and says how a failed request ends', () => {
    show({ state: 'revoked', projectName: 'Msingi Library' });
    state.ask = { isSuccess: true };
    const { unmount } = render(<EmailLinkPage token="t" />);
    expect(screen.getByRole('status')).toHaveTextContent('The project manager has been told');
    expect(screen.queryByRole('button', { name: 'Send me a new one' })).toBeNull();
    unmount();
    state.ask = { isError: true };
    render(<EmailLinkPage token="t" />);
    expect(screen.getByRole('alert')).toHaveTextContent('We could not send your request');
  });

  it('offers no way to ask for a link that is not one of ours', () => {
    show({ state: 'invalid' });
    render(<EmailLinkPage token="t" />);
    expect(screen.getByRole('heading', { name: 'This link is not valid' })).toBeInTheDocument();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('shows a loading line, and a retry when the page could not be reached', async () => {
    state.link = { isPending: true, isError: false };
    const { unmount } = render(<EmailLinkPage token="t" />);
    expect(screen.getByRole('status')).toHaveTextContent('Opening your instruction');
    unmount();
    state.link = { isPending: false, isError: true };
    render(<EmailLinkPage token="t" />);
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(state.refetch).toHaveBeenCalled();
  });
});
