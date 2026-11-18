import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { NewDocumentDialog } from '@/components/documents/NewDocumentDialog';
import { ToastProvider } from '@/lib/toast';
import type { Discipline } from '@/types/view';

const create = vi.fn();
const upload = vi.fn();
vi.mock('@/lib/queries', () => ({
  useCreateDocument: () => ({ mutateAsync: (...args: unknown[]) => create(...args) }),
  useUploadEvidence: () => ({ mutateAsync: (...args: unknown[]) => upload(...args) }),
}));
vi.setConfig({ testTimeout: 30_000 });

const doc = (n: number) => ({ id: `doc-${n}`, reference: `DOC-000${n}`, revisions: [{ id: `rev-${n}` }] });
const pdf = (name: string) => new File(['x'], name, { type: 'application/pdf' });
const DISCIPLINES = [] as unknown as Discipline[];

function open() {
  const onClose = vi.fn();
  const onCreated = vi.fn();
  const view = render(
    <ToastProvider>
      <NewDocumentDialog projectId="p" disciplines={DISCIPLINES} onClose={onClose} onCreated={onCreated} />
    </ToastProvider>,
  );
  const input = () => view.container.ownerDocument.querySelector<HTMLInputElement>('input[type=file]')!;
  return { onClose, onCreated, input, user: userEvent.setup({ delay: null, applyAccept: false }) };
}

beforeEach(() => {
  create.mockReset();
  upload.mockReset().mockResolvedValue(undefined);
  let n = 0;
  create.mockImplementation(async () => doc(++n));
});

describe('adding documents', () => {
  it('still adds one document from one file, titled as typed, and opens it', async () => {
    const { input, user, onClose, onCreated } = open();
    await user.type(screen.getByLabelText(/^title(?! for)/i), 'Structural specification');
    await user.upload(input(), pdf('spec.pdf'));
    await user.click(screen.getByRole('button', { name: /^add document$/i }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(create).toHaveBeenCalledTimes(1);
    expect(create.mock.calls[0]![0]).toMatchObject({ title: 'Structural specification' });
    expect(upload).toHaveBeenCalledWith(expect.objectContaining({ entityType: 'document_revision', entityId: 'rev-1' }));
    expect(onCreated).toHaveBeenCalledWith('doc-1');
  });

  it('adds one document for each of several files, titled from the file names, which can be changed first', async () => {
    const { input, user, onClose, onCreated } = open();
    await user.upload(input(), [pdf('Site_plan_rev_B.pdf'), pdf('Fire strategy.pdf')]);
    expect(screen.queryByLabelText(/^title(?! for)/i)).toBeNull();
    const first = screen.getByLabelText('Title for Site_plan_rev_B.pdf');
    expect(first).toHaveValue('Site plan rev B');
    expect(screen.getByLabelText('Title for Fire strategy.pdf')).toHaveValue('Fire strategy');
    fireEvent.change(first, { target: { value: 'Site plan, revision B' } });
    await user.click(screen.getByRole('button', { name: /add 2 documents/i }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(create.mock.calls.map((call) => (call[0] as { title: string }).title).sort()).toEqual(['Fire strategy', 'Site plan, revision B']);
    expect(upload).toHaveBeenCalledTimes(2);
    // Several documents: none is opened.
    expect(onCreated).not.toHaveBeenCalled();
  });

  it('cannot be saved while any title is too short', async () => {
    const { input, user } = open();
    await user.upload(input(), [pdf('a.pdf'), pdf('Fire strategy.pdf')]);
    expect(screen.getByRole('button', { name: /add 2 documents/i })).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Title for a.pdf'), { target: { value: 'Drawing A' } });
    expect(screen.getByRole('button', { name: /add 2 documents/i })).toBeEnabled();
  });

  it('keeps open, with only the file that failed, when one document could not be created, so it can be tried again', async () => {
    let n = 0;
    create.mockReset().mockImplementation(async (body: { title: string }) => {
      if (body.title === 'Broken file') throw new Error('The server is busy');
      return doc(++n);
    });
    const { input, user, onClose } = open();
    await user.upload(input(), [pdf('Good file.pdf'), pdf('Broken file.pdf')]);
    await user.click(screen.getByRole('button', { name: /add 2 documents/i }));
    expect(await screen.findByText(/1 of 2 documents added/i)).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByText('Broken file.pdf')).toBeInTheDocument();
    expect(screen.queryByText('Good file.pdf')).toBeNull();
    expect(screen.getByLabelText(/^title(?! for)/i)).toHaveValue('Broken file');
    expect(screen.getByRole('button', { name: /^add document$/i })).toBeEnabled();
  });

  it('says which documents were saved without their file, and does not offer to create them again', async () => {
    upload.mockReset().mockRejectedValueOnce(new Error('Upload failed')).mockResolvedValue(undefined);
    const { input, user, onClose } = open();
    await user.upload(input(), [pdf('one.pdf'), pdf('two long name.pdf')]);
    fireEvent.change(screen.getByLabelText('Title for one.pdf'), { target: { value: 'Drawing one' } });
    await user.click(screen.getByRole('button', { name: /add 2 documents/i }));
    expect(await screen.findByText(/saved without their file/i)).toBeInTheDocument();
    await waitFor(() => expect(onClose).toHaveBeenCalled());
  });

  it('stops the form and keeps everything typed when none of the documents could be created', async () => {
    create.mockReset().mockRejectedValue(new Error('Not allowed'));
    const { input, user, onClose } = open();
    await user.upload(input(), [pdf('Drawing one.pdf'), pdf('Drawing two.pdf')]);
    await user.click(screen.getByRole('button', { name: /add 2 documents/i }));
    await waitFor(() => expect(create).toHaveBeenCalledTimes(2));
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Title for Drawing one.pdf')).toBeInTheDocument();
  });
});
