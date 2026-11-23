import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { InstructionEmailPanel } from '@/components/inspection/InstructionEmailPanel';
import { gmailUrl, mailtoUrl, type EmailContact, type PreparedEmails } from '@/lib/instruction-emails';

import { expectNoAxeViolations } from './axe';

const mocks = vi.hoisted(() => ({
  status: { isPending: false, data: { contacts: [] as unknown[] } },
  prepare: vi.fn(),
  opened: vi.fn(),
  confirm: vi.fn(),
  send: vi.fn(),
  toast: { success: vi.fn(), error: vi.fn() },
}));
vi.mock('@/lib/toast', () => ({ useToast: () => mocks.toast }));
vi.mock('@/lib/instruction-emails', async (original) => ({
  ...(await original<Record<string, unknown>>()),
  useEmailStatus: () => mocks.status,
  useEmailActions: () => ({
    prepare: { isPending: false, mutateAsync: mocks.prepare },
    opened: { isPending: false, mutateAsync: mocks.opened },
    confirm: { isPending: false, mutateAsync: mocks.confirm },
    send: { isPending: false, mutateAsync: mocks.send },
  }),
}));

const contact = (over: Partial<EmailContact> = {}): EmailContact => ({ contactUserId: 'u1', party: 'contractor', copiedOn: [], name: 'Collins Ogola', email: 'collins@build.test', emailId: null, state: 'not_prepared', preparedAt: null, confirmedAt: null, confirmedByName: null, ...over });
const prepared: PreparedEmails = {
  reference: 'INS-0001',
  drafts: [{ emailId: 'e1', contactUserId: 'u1', party: 'contractor', name: 'Collins Ogola', to: 'collins@build.test', cc: ['pm@pleng.test', 'cow@pleng.test'], subject: '[PRJ-1 Test] INS-0001 issued: Lintel & beam', body: 'Dear Collins,\n\nhttps://app.test/l/abc' }],
};
const set = (...rows: EmailContact[]) => { mocks.status = { isPending: false, data: { contacts: rows } }; };

beforeEach(() => {
  mocks.prepare.mockReset().mockResolvedValue(prepared);
  mocks.opened.mockReset().mockResolvedValue({});
  mocks.confirm.mockReset().mockResolvedValue({});
  mocks.send.mockReset().mockResolvedValue({});
  mocks.toast.success.mockReset();
  mocks.toast.error.mockReset();
});

describe('the mail links', () => {
  it('fill the mail app with the address, the team in copy, the subject and the words, all encoded', () => {
    const url = mailtoUrl(prepared.drafts[0]!, prepared.drafts[0]!.cc);
    expect(url.startsWith('mailto:collins@build.test?')).toBe(true);
    expect(url).toContain('cc=pm%40pleng.test%2Ccow%40pleng.test');
    expect(url).toContain('subject=%5BPRJ-1%20Test%5D%20INS-0001%20issued%3A%20Lintel%20%26%20beam');
    expect(url).toContain('body=Dear%20Collins%2C%0A%0Ahttps%3A%2F%2Fapp.test%2Fl%2Fabc');
  });

  it('fill Gmail the same way, and leave out cc when there is no one to copy', () => {
    const url = gmailUrl(prepared.drafts[0]!, []);
    expect(url.startsWith('https://mail.google.com/mail/?view=cm&fs=1&to=collins%40build.test')).toBe(true);
    expect(url).not.toContain('cc=');
    expect(url).toContain('su=');
  });
});

describe('the email panel', () => {
  it('says who has not been emailed, and prepares the email on request', async () => {
    set(contact());
    render(<InstructionEmailPanel projectId="p" instructionId="i" />);
    expect(screen.getByText('Not emailed')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Prepare the email' }));
    await waitFor(() => expect(mocks.prepare).toHaveBeenCalled());
    expect(mocks.toast.success).toHaveBeenCalledWith('The email is ready.');
  });

  it('offers a reminder only once the contractor has been emailed, and asks for the reminder wording', async () => {
    set(contact());
    const { unmount } = render(<InstructionEmailPanel projectId="p" instructionId="i" />);
    expect(screen.queryByRole('button', { name: 'Prepare a reminder' })).not.toBeInTheDocument();
    unmount();
    set(contact({ emailId: 'e1', state: 'sent_confirmed' }));
    render(<InstructionEmailPanel projectId="p" instructionId="i" remindFirst />);
    await userEvent.click(screen.getByRole('button', { name: 'Prepare a reminder' }));
    await waitFor(() => expect(mocks.prepare).toHaveBeenCalledWith({ parties: ['contractor'], reminder: true }));
  });

  it('offers the mail app, Gmail, "I sent it" and the platform once a draft is ready, and records the draft being opened', async () => {
    set(contact({ emailId: 'e1', state: 'prepared' }));
    render(<InstructionEmailPanel projectId="p" instructionId="i" />);
    await userEvent.click(screen.getByRole('button', { name: 'Prepare the email again' }));
    const mailApp = await screen.findByRole('link', { name: /Open the email to Collins Ogola in my mail app/ });
    expect(mailApp.getAttribute('href')).toContain('mailto:collins@build.test');
    const gmail = screen.getByRole('link', { name: /in Gmail/ });
    expect(gmail).toHaveAttribute('target', '_blank');
    expect(gmail).toHaveAttribute('rel', expect.stringContaining('noopener'));
    mailApp.addEventListener('click', (event) => event.preventDefault());
    await userEvent.click(mailApp);
    expect(mocks.opened).toHaveBeenCalledWith('e1');
    await userEvent.click(screen.getByRole('button', { name: /I sent the email to Collins Ogola/ }));
    await waitFor(() => expect(mocks.confirm).toHaveBeenCalledWith('e1'));
    await userEvent.click(screen.getByRole('button', { name: /from the platform instead/ }));
    await waitFor(() => expect(mocks.send).toHaveBeenCalledWith('e1'));
  });

  it('makes the drafts by itself right after issuing', async () => {
    set(contact({ emailId: 'e1', state: 'prepared' }));
    render(<InstructionEmailPanel projectId="p" instructionId="i" autoPrepare />);
    await waitFor(() => expect(mocks.prepare).toHaveBeenCalledTimes(1));
    expect(await screen.findByRole('link', { name: /in my mail app/ })).toBeInTheDocument();
  });

  it('shows who confirmed it and when, with no buttons once sent', async () => {
    set(contact({ emailId: 'e1', state: 'sent_confirmed', confirmedAt: '2026-11-20T08:00:00Z', confirmedByName: 'Eng. Kariuki' }), contact({ contactUserId: 'u2', name: 'Amina Yusuf', state: 'sent_platform', confirmedAt: '2026-11-20T09:00:00Z' }));
    const { container } = render(<InstructionEmailPanel projectId="p" instructionId="i" />);
    expect(screen.getByText(/Sent, confirmed by Eng\. Kariuki/)).toBeInTheDocument();
    expect(screen.getByText(/Sent from the platform/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /I sent the email/ })).toBeNull();
    await expectNoAxeViolations(container);
  });

  it('says so when there is no one to email', () => {
    set();
    render(<InstructionEmailPanel projectId="p" instructionId="i" />);
    expect(screen.getByText(/no contractor, client or beneficiary representative/)).toBeInTheDocument();
  });

  it('shows the server\'s words when something fails', async () => {
    set(contact());
    mocks.prepare.mockRejectedValue(new Error('Boom'));
    render(<InstructionEmailPanel projectId="p" instructionId="i" />);
    await userEvent.click(screen.getByRole('button', { name: 'Prepare the email' }));
    await waitFor(() => expect(mocks.toast.error).toHaveBeenCalled());
  });

  it('groups people by party, and offers "Prepare email" for a client or beneficiary only when none is ready', async () => {
    set(contact(), contact({ contactUserId: 'u2', party: 'client', name: 'Amina Yusuf', email: 'amina@client.test' }), contact({ contactUserId: 'u3', party: 'beneficiary', name: 'Grace Wanjiku', email: 'grace@school.test', state: 'prepared', emailId: 'e9' }));
    render(<InstructionEmailPanel projectId="p" instructionId="i" />);
    expect(screen.getByText('Contractor')).toBeInTheDocument();
    expect(screen.getByText('Client')).toBeInTheDocument();
    expect(screen.getByText('Beneficiary')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Prepare the email to Collins Ogola' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Prepare the email to Grace Wanjiku' })).toBeNull();
    mocks.prepare.mockResolvedValue({ reference: 'INS-0001', drafts: [{ ...prepared.drafts[0]!, emailId: 'e2', contactUserId: 'u2', party: 'client', name: 'Amina Yusuf', to: 'amina@client.test', cc: [] }] });
    await userEvent.click(screen.getByRole('button', { name: 'Prepare the email to Amina Yusuf' }));
    await waitFor(() => expect(mocks.prepare).toHaveBeenCalledWith({ userIds: ['u2'] }));
  });

  it('says whose email a copy-only person is copied on, and gives them no buttons', async () => {
    set(contact({ emailId: 'e1', state: 'prepared' }), contact({ contactUserId: 'u4', name: 'Peter Kimani', state: 'copy_only', copiedOn: ['Collins Ogola'] }), contact({ contactUserId: 'u5', name: 'Lone Rep', state: 'copy_only' }));
    const { container } = render(<InstructionEmailPanel projectId="p" instructionId="i" />);
    expect(screen.getByText("Copied on Collins Ogola's email")).toBeInTheDocument();
    expect(screen.getByText(/no colleague of theirs is emailed/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Peter Kimani/ })).toBeNull();
    await expectNoAxeViolations(container);
  });
});
