import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { LinkActions } from '@/components/links/LinkActions';
import { ApiError } from '@/lib/api';
import type { ApiLinkView, LinkAction } from '@/types/api';

import { expectNoAxeViolations } from './axe';

const mocks = vi.hoisted(() => ({
  sendCode: vi.fn(),
  verify: vi.fn(),
  act: vi.fn(),
  upload: vi.fn(),
  stored: null as string | null,
  storePass: vi.fn(),
  forgetPass: vi.fn(),
}));
vi.mock('@/lib/email-links', async (original) => ({
  ...(await original<Record<string, unknown>>()),
  readStoredPass: () => mocks.stored,
  storePass: mocks.storePass,
  forgetPass: mocks.forgetPass,
  uploadLinkFile: mocks.upload,
  useSendLinkCode: () => ({ isPending: false, mutateAsync: mocks.sendCode }),
  useVerifyLinkCode: () => ({ isPending: false, mutateAsync: mocks.verify }),
  useLinkAction: () => ({ isPending: false, mutateAsync: mocks.act }),
}));
vi.mock('@/components/sim/EvidencePicker', () => ({
  EvidencePicker: ({ onChange }: { onChange: (files: File[]) => void }) => <button type="button" onClick={() => onChange([new File(['x'], 'done.jpg', { type: 'image/jpeg' })])}>pick photo</button>,
}));

type Valid = Extract<ApiLinkView, { state: 'valid' }>;
const view = (available: LinkAction[], blockedReason: string | null = null): Valid => ({
  state: 'valid',
  contactName: 'Collins Ogola',
  project: { name: 'Msingi Library', reference: 'PRJ-0007' },
  instruction: { id: 'i1', reference: 'INS-0001', title: 'T', body: 'B', status: 'issued', statusLabel: 'Issued', typeLabel: null, dueDate: null, isOverdue: false, issuedAt: null, issuedByName: null, linkEndsOn: null },
  files: [],
  acknowledgedBy: null,
  conversation: [],
  actions: { available, blockedReason },
});

beforeEach(() => {
  mocks.stored = null;
  mocks.sendCode.mockReset().mockResolvedValue({ sentTo: 'c***@build.test' });
  mocks.verify.mockReset().mockResolvedValue({ pass: 'PASS', expiresAt: '2099-01-01T00:00:00Z' });
  mocks.act.mockReset().mockResolvedValue({});
  mocks.upload.mockReset().mockResolvedValue(undefined);
  mocks.storePass.mockReset();
  mocks.forgetPass.mockReset();
});

describe('acting from an email link', () => {
  it('asks for the code first: no action button until the right code is given', async () => {
    const { container } = render(<LinkActions token="t" view={view(['acknowledge', 'ask_question', 'respond'])} />);
    expect(screen.queryByRole('button', { name: 'Acknowledge this instruction' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: "Confirm it's you" }));
    expect(await screen.findByText(/We sent a code to c\*\*\*@build\.test/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Check code' })).toBeDisabled();
    await expectNoAxeViolations(container);
    await userEvent.type(screen.getByLabelText('6-digit code'), '48a2913x');
    expect(screen.getByLabelText('6-digit code')).toHaveValue('482913');
    await userEvent.click(screen.getByRole('button', { name: 'Check code' }));
    expect(mocks.verify).toHaveBeenCalledWith('482913');
    expect(mocks.storePass).toHaveBeenCalledWith('t', 'PASS', '2099-01-01T00:00:00Z');
    expect(await screen.findByRole('button', { name: 'Acknowledge this instruction' })).toBeInTheDocument();
  });

  it('shows the reason in words when the code is wrong or cannot be sent', async () => {
    mocks.verify.mockRejectedValue(new ApiError({ status: 400, code: 'VALIDATION_ERROR', message: 'That code is not right. 4 tries left.' }));
    render(<LinkActions token="t" view={view(['acknowledge'])} />);
    await userEvent.click(screen.getByRole('button', { name: "Confirm it's you" }));
    await userEvent.type(await screen.findByLabelText('6-digit code'), '000000');
    await userEvent.click(screen.getByRole('button', { name: 'Check code' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('That code is not right. 4 tries left.');
    expect(screen.queryByRole('button', { name: 'Acknowledge this instruction' })).toBeNull();
    mocks.sendCode.mockRejectedValue(new ApiError({ status: 409, code: 'CONFLICT', message: 'Email is switched off at the moment' }));
    await userEvent.click(screen.getByRole('button', { name: 'Send a new code' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Email is switched off');
  });

  it('acknowledges after a confirm step that says what it means, then says it is done', async () => {
    mocks.stored = 'PASS';
    render(<LinkActions token="t" view={view(['acknowledge', 'ask_question', 'respond'])} />);
    await userEvent.click(screen.getByRole('button', { name: 'Acknowledge this instruction' }));
    expect(screen.getByText(/recorded with your name and the time/)).toBeInTheDocument();
    expect(mocks.act).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Yes, acknowledge' }));
    expect(mocks.act).toHaveBeenCalledWith({ action: 'acknowledge' });
    expect(await screen.findByRole('status')).toHaveTextContent('Acknowledged. PLENG has been told.');
  });

  it('sends a question, and will not send an empty one', async () => {
    mocks.stored = 'PASS';
    render(<LinkActions token="t" view={view(['ask_question', 'respond'])} />);
    await userEvent.click(screen.getByRole('button', { name: 'Ask a question' }));
    expect(screen.getByRole('button', { name: 'Send' })).toBeDisabled();
    await userEvent.type(screen.getByLabelText('Your question'), 'Which window is W3?');
    await userEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(mocks.act).toHaveBeenCalledWith({ action: 'ask_question', text: 'Which window is W3?' });
    expect(await screen.findByRole('status')).toHaveTextContent('Your question has been sent to PLENG.');
  });

  it('uploads the photos first, then sends the work; if a photo fails nothing is sent', async () => {
    mocks.stored = 'PASS';
    render(<LinkActions token="t" view={view(['submit_work', 'respond'])} />);
    await userEvent.click(screen.getByRole('button', { name: 'Send finished work for checking' }));
    await userEvent.click(screen.getByRole('button', { name: 'pick photo' }));
    await userEvent.type(screen.getByLabelText('A note for PLENG (optional)'), 'All done');
    mocks.upload.mockRejectedValueOnce(new ApiError({ status: 0, code: 'UPLOAD_FAILED', message: 'The file could not be sent. Check your connection and try again.' }));
    await userEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('No connection');
    expect(mocks.act).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Send' }));
    await waitFor(() => expect(mocks.act).toHaveBeenCalledWith({ action: 'submit_work', note: 'All done' }));
    expect(mocks.upload).toHaveBeenLastCalledWith('t', 'PASS', 'i1', expect.any(File));
    expect(await screen.findByRole('status')).toHaveTextContent('Sent for checking');
  });

  it('asks for a new code when the pass has run out', async () => {
    mocks.stored = 'PASS';
    mocks.act.mockRejectedValue(new ApiError({ status: 403, code: 'FORBIDDEN', message: 'Confirm it is you first, with the code we email you.' }));
    render(<LinkActions token="t" view={view(['respond'])} />);
    await userEvent.click(screen.getByRole('button', { name: 'Add a progress note' }));
    await userEvent.type(screen.getByLabelText('Your note'), 'Started');
    await userEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(await screen.findByRole('button', { name: "Confirm it's you" })).toBeInTheDocument();
    expect(mocks.forgetPass).toHaveBeenCalledWith('t');
  });

  it('shows why nothing can be done, and shows nothing for a person with no actions', () => {
    const { unmount } = render(<LinkActions token="t" view={view([], 'This instruction is closed, so nothing more can be done from this link.')} />);
    expect(screen.getByText(/This instruction is closed/)).toBeInTheDocument();
    expect(screen.queryByRole('button')).toBeNull();
    unmount();
    const { container } = render(<LinkActions token="t" view={view([])} />);
    expect(container).toBeEmptyDOMElement();
  });
});
