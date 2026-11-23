import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { RecordForContractorDialog } from '@/components/inspection/RecordForContractorDialog';

import { expectNoAxeViolations } from './axe';

const mocks = vi.hoisted(() => ({
  members: { isSuccess: true, data: [] as unknown[] },
  record: vi.fn(),
  upload: vi.fn(),
  toast: { success: vi.fn(), error: vi.fn() },
}));
vi.mock('@/lib/toast', () => ({ useToast: () => mocks.toast }));
vi.mock('@/lib/queries', () => ({
  useMembers: () => mocks.members,
  useRecordForContractor: () => ({ mutateAsync: mocks.record }),
  useUploadEvidence: () => ({ mutateAsync: mocks.upload }),
}));
URL.createObjectURL = vi.fn(() => 'blob:preview');
URL.revokeObjectURL = vi.fn();

const member = (userId: string, fullName: string, role = 'contractor_representative', status = 'active') => ({ id: `m-${userId}`, userId, fullName, role, status });
const onClose = vi.fn();
const open = () => render(<RecordForContractorDialog projectId="p" instructionId="i1" reference="INS-0001" onClose={onClose} />);

beforeEach(() => {
  mocks.members = { isSuccess: true, data: [member('u1', 'Collins Ogola'), member('u2', 'Amina Yusuf'), member('u3', 'Wanjiru Kamau', 'consultant'), member('u4', 'Left Rep', 'contractor_representative', 'ended')] };
  mocks.record.mockReset().mockResolvedValue({});
  mocks.upload.mockReset().mockResolvedValue({});
  mocks.toast.success.mockReset();
  mocks.toast.error.mockReset();
  onClose.mockReset();
});

describe('Record for the contractor', () => {
  it('offers only the active contractor representatives, and has no accessibility problems', async () => {
    const { baseElement } = open();
    const options = screen.getAllByRole('option').map((option) => option.textContent);
    expect(options).toContain('Collins Ogola');
    expect(options).toContain('Amina Yusuf');
    expect(options).not.toContain('Wanjiru Kamau');
    expect(options).not.toContain('Left Rep');
    await expectNoAxeViolations(baseElement);
  });

  it('will not record without a person, or without words where words are needed', async () => {
    open();
    await userEvent.click(screen.getByRole('button', { name: 'Record it' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Choose who said it.');
    await userEvent.selectOptions(screen.getByLabelText(/Who said it/), 'u1');
    await userEvent.selectOptions(screen.getByLabelText(/What they did/), 'ask_question');
    await userEvent.click(screen.getByRole('button', { name: 'Record it' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Write what was said.');
    expect(mocks.record).not.toHaveBeenCalled();
  });

  it('records an acknowledgement with no words, and says who, how and when', async () => {
    open();
    await userEvent.selectOptions(screen.getByLabelText(/Who said it/), 'u1');
    await userEvent.selectOptions(screen.getByLabelText(/How they told you/), 'whatsapp');
    await userEvent.click(screen.getByRole('button', { name: 'Record it' }));
    await waitFor(() => expect(mocks.record).toHaveBeenCalledTimes(1));
    expect(mocks.record).toHaveBeenCalledWith(expect.objectContaining({ instructionId: 'i1', contactUserId: 'u1', action: 'acknowledge', method: 'whatsapp', happenedAt: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/) }));
    expect(mocks.record.mock.calls[0]![0]).not.toHaveProperty('note');
    expect(mocks.toast.success).toHaveBeenCalledWith('Recorded on INS-0001.');
    expect(onClose).toHaveBeenCalled();
  });

  it('picks the only contractor representative by itself, and sends the words with finished work', async () => {
    mocks.members = { isSuccess: true, data: [member('u1', 'Collins Ogola')] };
    open();
    await userEvent.selectOptions(screen.getByLabelText(/What they did/), 'submit_work');
    await userEvent.type(screen.getByLabelText(/What was said/), '  Lintel replaced.  ');
    await userEvent.click(screen.getByRole('button', { name: 'Record it' }));
    await waitFor(() => expect(mocks.record).toHaveBeenCalledWith(expect.objectContaining({ contactUserId: 'u1', action: 'submit_work', note: 'Lintel replaced.' })));
  });

  it('refuses a time in the future', async () => {
    open();
    await userEvent.selectOptions(screen.getByLabelText(/Who said it/), 'u1');
    const when = screen.getByLabelText(/When/);
    await userEvent.clear(when);
    await userEvent.type(when, '2099-01-01T10:00');
    await userEvent.click(screen.getByRole('button', { name: 'Record it' }));
    expect(screen.getByRole('alert')).toHaveTextContent('The time cannot be in the future.');
    expect(mocks.record).not.toHaveBeenCalled();
  });

  it('uploads the photos first, and writes nothing down if one fails', async () => {
    open();
    await userEvent.selectOptions(screen.getByLabelText(/Who said it/), 'u1');
    const gallery = document.querySelector<HTMLInputElement>('input[type=file][multiple]')!;
    await userEvent.upload(gallery, [new File(['x'], 'lintel.jpg', { type: 'image/jpeg' })]);
    mocks.upload.mockRejectedValueOnce(new Error('Upload failed'));
    await userEvent.click(screen.getByRole('button', { name: 'Record it' }));
    await waitFor(() => expect(mocks.upload).toHaveBeenCalledTimes(1));
    expect(mocks.record).not.toHaveBeenCalled();
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    mocks.upload.mockResolvedValue({});
    await userEvent.click(screen.getByRole('button', { name: 'Record it' }));
    await waitFor(() => expect(mocks.record).toHaveBeenCalledTimes(1));
    expect(mocks.upload.mock.invocationCallOrder[1]!).toBeLessThan(mocks.record.mock.invocationCallOrder[0]!);
  });

  it('keeps the form open and says why when the server refuses', async () => {
    open();
    await userEvent.selectOptions(screen.getByLabelText(/Who said it/), 'u1');
    mocks.record.mockRejectedValue(new Error('Nope'));
    await userEvent.click(screen.getByRole('button', { name: 'Record it' }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });
});
