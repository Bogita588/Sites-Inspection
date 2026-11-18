import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { AcknowledgeSeveral } from '@/components/inspection/AcknowledgeSeveral';
import { numberingFor } from '@/lib/instruction-groups';
import type { SiteInstruction } from '@/types/view';

const make = (n: number, over: Partial<SiteInstruction> = {}): SiteInstruction =>
  ({ id: `i${n}`, reference: `INS-000${n}`, title: `Directive ${n}`, status: 'issued', dueDate: '2026-12-01', observationId: 'o1', observationReference: 'OBS-0012', ...over }) as SiteInstruction;
const user = () => userEvent.setup({ delay: null });

describe('numbering instructions written for one observation', () => {
  it('numbers them in the order written, and leaves a lone instruction unnumbered', () => {
    const map = numberingFor([make(3), make(1), make(2), make(4, { observationId: 'o2', observationReference: 'OBS-0013' })]);
    expect(map.get('i1')).toMatchObject({ n: 1, of: 3, observationReference: 'OBS-0012' });
    expect(map.get('i3')).toMatchObject({ n: 3, of: 3 });
    expect(map.has('i4')).toBe(false);
  });
});

describe('acknowledging several instructions', () => {
  it('stays out of the way when fewer than two are waiting', () => {
    const { container } = render(<AcknowledgeSeveral instructions={[make(1)]} onAcknowledge={vi.fn()} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('asks to confirm, then acknowledges each chosen instruction on its own, with the usual comment', async () => {
    const onAcknowledge = vi.fn().mockResolvedValue(undefined);
    const u = user();
    render(<AcknowledgeSeveral instructions={[make(1), make(2), make(3, { status: 'acknowledged' })]} onAcknowledge={onAcknowledge} />);
    await u.click(screen.getByRole('button', { name: 'Acknowledge several at once' }));
    expect(screen.queryByText('INS-0003')).not.toBeInTheDocument();
    await u.click(screen.getByLabelText('Select all 2 for OBS-0012'));
    await u.click(screen.getByRole('button', { name: 'Acknowledge selected (2)' }));
    expect(screen.getByRole('alertdialog')).toHaveTextContent('INS-0001, INS-0002');
    expect(onAcknowledge).not.toHaveBeenCalled();
    await u.click(screen.getByRole('button', { name: 'Yes, acknowledge them' }));
    await waitFor(() => expect(onAcknowledge).toHaveBeenCalledTimes(2));
    expect(onAcknowledge.mock.calls.map((call) => call[0])).toEqual(['i1', 'i2']);
    expect(onAcknowledge.mock.calls[0]![1]).toMatch(/acknowledges receipt/i);
    expect(await screen.findByRole('status')).toHaveTextContent('2 instructions acknowledged.');
  });

  it('does not stop at one that fails, and names it', async () => {
    const onAcknowledge = vi.fn().mockImplementation((id: string) => (id === 'i1' ? Promise.reject(new Error('Changed by someone else')) : Promise.resolve()));
    const u = user();
    render(<AcknowledgeSeveral instructions={[make(1), make(2)]} onAcknowledge={onAcknowledge} />);
    await u.click(screen.getByRole('button', { name: 'Acknowledge several at once' }));
    await u.click(screen.getByLabelText('Select all 2 for OBS-0012'));
    await u.click(screen.getByRole('button', { name: 'Acknowledge selected (2)' }));
    await u.click(screen.getByRole('button', { name: 'Yes, acknowledge them' }));
    const status = await screen.findByRole('status');
    expect(onAcknowledge).toHaveBeenCalledTimes(2);
    expect(status).toHaveTextContent('1 instruction acknowledged.');
    expect(status).toHaveTextContent('INS-0001 could not be acknowledged');
  });

  it('cannot be confirmed with nothing chosen', async () => {
    const u = user();
    render(<AcknowledgeSeveral instructions={[make(1), make(2)]} onAcknowledge={vi.fn()} />);
    await u.click(screen.getByRole('button', { name: 'Acknowledge several at once' }));
    expect(screen.getByRole('button', { name: 'Acknowledge selected (0)' })).toBeDisabled();
  });
});
