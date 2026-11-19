import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { SimPagePdfButton } from '@/components/sim/SimPagePdfButton';

const download = vi.fn();
vi.mock('@/lib/download', () => ({ downloadSimPagePdf: (...args: unknown[]) => download(...args) }));

beforeEach(() => download.mockReset());

describe('the Download PDF button on a page of the manual', () => {
  it('downloads the printed page of this inspection', async () => {
    download.mockResolvedValue(undefined);
    render(<SimPagePdfButton projectId="p1" visitId="v1" reference="SIM-0007" />);
    await userEvent.click(screen.getByRole('button', { name: 'Download SIM-0007 as PDF' }));
    expect(download).toHaveBeenCalledWith('p1', 'v1', 'SIM-0007-SIM');
  });

  it('says it is preparing, and cannot be pressed twice while it works', async () => {
    let finish: () => void = () => {};
    download.mockReturnValue(new Promise<void>((resolve) => { finish = resolve; }));
    render(<SimPagePdfButton projectId="p1" visitId="v1" reference="SIM-0007" />);
    await userEvent.click(screen.getByRole('button'));
    expect(screen.getByRole('button')).toBeDisabled();
    expect(screen.getByRole('button')).toHaveTextContent(/preparing the pdf/i);
    finish();
    await vi.waitFor(() => expect(screen.getByRole('button')).toBeEnabled());
    expect(download).toHaveBeenCalledTimes(1);
  });

  it('says what went wrong, in words, and can be tried again', async () => {
    download.mockRejectedValueOnce(new Error('Site visit not found'));
    render(<SimPagePdfButton projectId="p1" visitId="v1" reference="SIM-0007" />);
    await userEvent.click(screen.getByRole('button'));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.getByRole('button')).toBeEnabled();
    download.mockResolvedValue(undefined);
    await userEvent.click(screen.getByRole('button'));
    await vi.waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
  });
});
