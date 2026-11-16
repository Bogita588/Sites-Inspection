import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { InstructionPdfButton } from '@/components/inspection/InstructionPdfButton';

const download = vi.fn();
const toastError = vi.fn();
vi.mock('@/lib/download', () => ({ downloadInstructionPdf: (...args: unknown[]) => download(...args) }));
vi.mock('@/lib/toast', () => ({ useToast: () => ({ error: toastError, success: vi.fn() }) }));

beforeEach(() => {
  download.mockReset();
  toastError.mockReset();
});

describe('the Download PDF button', () => {
  it('downloads the printed Site Instruction for this instruction', async () => {
    download.mockResolvedValue(undefined);
    render(<InstructionPdfButton projectId="p1" instructionId="i1" reference="INS-0007" />);
    await userEvent.click(screen.getByRole('button', { name: 'Download INS-0007 as PDF' }));
    expect(download).toHaveBeenCalledWith('p1', 'i1', 'INS-0007');
  });

  it('says so when the file could not be made, and can be tried again', async () => {
    download.mockRejectedValueOnce(new Error('Instruction not found'));
    render(<InstructionPdfButton projectId="p1" instructionId="i1" reference="INS-0007" />);
    await userEvent.click(screen.getByRole('button', { name: /download/i }));
    await vi.waitFor(() => expect(toastError).toHaveBeenCalled());
    expect(screen.getByRole('button', { name: /download/i })).toBeEnabled();
  });
});
