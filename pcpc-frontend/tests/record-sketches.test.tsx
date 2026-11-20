import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { useRecordActions } from '@/lib/record';

const order: string[] = [];
const create = vi.fn();
const transition = vi.fn();
const upload = vi.fn();
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));

vi.mock('@/lib/toast', () => ({ useToast: () => toast }));
vi.mock('@/lib/queries', () => ({
  useCreateObservation: () => ({ mutateAsync: vi.fn() }),
  useUpdateObservation: () => ({ mutateAsync: vi.fn() }),
  useCreateInstruction: () => ({ mutateAsync: create }),
  useTransitionInstruction: () => ({ mutateAsync: transition }),
  useAmendInstruction: () => ({ mutateAsync: vi.fn() }),
  useUpdateInstructionDraft: () => ({ mutateAsync: vi.fn() }),
  useUploadEvidence: () => ({ mutateAsync: upload }),
}));

const sketch = (name: string) => new File(['png'], name, { type: 'image/png' });
const data = { body: 'Cast the slab', instructionType: 'technical_direction', dueDate: '2026-12-01', issueImmediately: true } as never;

beforeEach(() => {
  order.length = 0;
  toast.success.mockReset();
  toast.error.mockReset();
  create.mockReset().mockImplementation(async () => { order.push('create'); return { id: 'i1', reference: 'INS-0001' }; });
  transition.mockReset().mockImplementation(async () => { order.push('issue'); });
  upload.mockReset().mockImplementation(async () => { order.push('upload'); });
});

describe('issuing an instruction with sketches', () => {
  it('attaches the sketches while it is still a draft, then issues it', async () => {
    const { result } = renderHook(() => useRecordActions('p', []));
    await result.current.issueInstruction({ ...(data as object), sketches: [sketch('sketch-1.png'), sketch('sketch-2.png')] } as never);
    expect(order).toEqual(['create', 'upload', 'upload', 'issue']);
    expect(upload).toHaveBeenCalledWith(expect.objectContaining({ entityType: 'instruction', entityId: 'i1' }));
    expect(toast.success).toHaveBeenCalledWith('Instruction issued.');
  });

  it('keeps it as a draft, and says so, when a sketch does not upload, rather than issuing it without its sketch', async () => {
    upload.mockRejectedValue(new Error('Network down'));
    const { result } = renderHook(() => useRecordActions('p', []));
    await result.current.issueInstruction({ ...(data as object), sketches: [sketch('sketch-1.png')] } as never);
    expect(transition).not.toHaveBeenCalled();
    expect(toast.error).toHaveBeenCalledWith(expect.stringContaining('INS-0001 was saved as a draft, but its sketch did not upload'));
  });

  it('issues straight away when there are no sketches, as before', async () => {
    const { result } = renderHook(() => useRecordActions('p', []));
    await result.current.issueInstruction(data);
    expect(order).toEqual(['create', 'issue']);
  });
});
