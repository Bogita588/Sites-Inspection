import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { FileAdder } from '@/components/guest/FileAdder';

const photo = new File(['x'], 'crack.jpg', { type: 'image/jpeg' });
const certificate = new File(['x'], 'test-certificate.pdf', { type: 'application/pdf' });
const program = new File(['x'], 'run.exe', { type: 'application/x-msdownload' });

const input = () => document.querySelector<HTMLInputElement>('input[type=file]')!;

describe('the guest page file adder', () => {
  it('sends each chosen photo or document, one by one, and says what was sent', async () => {
    const onFile = vi.fn().mockResolvedValue(undefined);
    const user = userEvent.setup({ delay: null });
    render(<FileAdder disabled={false} onFile={onFile} />);
    await user.upload(input(), [photo, certificate]);
    await waitFor(() => expect(onFile).toHaveBeenCalledTimes(2));
    expect(onFile).toHaveBeenNthCalledWith(1, photo);
    expect(onFile).toHaveBeenNthCalledWith(2, certificate);
    expect(await screen.findByText('Sent: crack.jpg, test-certificate.pdf')).toBeInTheDocument();
  });

  it('refuses a file type the app does not take, without sending it, and still sends the good ones', async () => {
    const onFile = vi.fn().mockResolvedValue(undefined);
    const user = userEvent.setup({ delay: null, applyAccept: false });
    render(<FileAdder disabled={false} onFile={onFile} />);
    await user.upload(input(), [program, photo]);
    expect(await screen.findByRole('alert')).toHaveTextContent('run.exe');
    await waitFor(() => expect(onFile).toHaveBeenCalledTimes(1));
    expect(onFile).toHaveBeenCalledWith(photo);
  });

  it('shows why a file failed and keeps going with the others', async () => {
    const onFile = vi.fn().mockRejectedValueOnce(new Error('network')).mockResolvedValue(undefined);
    const user = userEvent.setup({ delay: null });
    render(<FileAdder disabled={false} onFile={onFile} />);
    await user.upload(input(), [photo, certificate]);
    expect(await screen.findByRole('alert')).toHaveTextContent('crack.jpg');
    expect(await screen.findByText('Sent: test-certificate.pdf')).toBeInTheDocument();
  });

  it('cannot be used until the person has confirmed it is them', () => {
    render(<FileAdder disabled onFile={vi.fn()} />);
    expect(input()).toBeDisabled();
  });
});
