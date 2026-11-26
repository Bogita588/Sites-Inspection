import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ReportSectionsPanel } from '@/components/weekly/ReportSectionsPanel';
import { RowsEditor, TargetsEditor } from '@/components/weekly/SectionEditors';

const mutateAsync = vi.fn();
const enabled = vi.hoisted(() => ({ value: ['equipment'] as string[] }));
const toast = { success: vi.fn(), error: vi.fn() };
vi.mock('@/lib/toast', () => ({ useToast: () => toast }));
vi.mock('@/lib/queries', () => ({
  useReportTemplate: () => ({ data: { optional: [{ key: 'meetings', number: '3.4', title: 'Site meetings' }, { key: 'equipment', number: '4.2', title: 'Equipment on site' }], enabled: enabled.value } }),
  useSetReportSections: () => ({ mutateAsync, isPending: false }),
}));
vi.setConfig({ testTimeout: 30_000 });

beforeEach(() => {
  vi.clearAllMocks();
  mutateAsync.mockResolvedValue({});
});

describe('the project manager chooses the extra sections', () => {
  it('shows what is on and switches one more on, keeping the others', async () => {
    render(<ReportSectionsPanel projectId="p1" />);
    expect(screen.getByRole('switch', { name: 'Equipment on site' })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('switch', { name: 'Site meetings' })).toHaveAttribute('aria-checked', 'false');
    await userEvent.setup({ delay: null }).click(screen.getByRole('switch', { name: 'Site meetings' }));
    expect(mutateAsync).toHaveBeenCalledWith(['equipment', 'meetings']);
  });

  it('switches one off, keeping the rest', async () => {
    render(<ReportSectionsPanel projectId="p1" />);
    await userEvent.setup({ delay: null }).click(screen.getByRole('switch', { name: 'Equipment on site' }));
    expect(mutateAsync).toHaveBeenCalledWith([]);
  });
});

describe('an extra section is filled in like the others', () => {
  it('saves an equipment row with the hours worked', async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(<RowsEditor kind="equipment" data={undefined} days={['2026-11-16']} day="2026-11-16" onDay={vi.fn()} choices={{ incidentCategories: [], weather: [], ppeStates: [] }} onSave={onSave} onBack={vi.fn()} />);
    const user = userEvent.setup({ delay: null });
    await user.click(screen.getByRole('button', { name: 'Add an item' }));
    await user.type(screen.getByLabelText(/^Equipment/), 'Excavator');
    await user.type(screen.getByLabelText(/^How many/), '1');
    await user.type(screen.getByLabelText(/^Hours worked/), '12');
    await user.click(screen.getByRole('button', { name: 'Save section' }));
    expect(onSave).toHaveBeenCalledWith({ none: false, items: [{ name: 'Excavator', number: 1, work: '', hours: 12 }] });
  });
});

describe('targets and deviation', () => {
  const lines = [{ id: 'a1', name: 'Slab', percent: 55, previousTarget: 60, deviation: -5, nextTarget: null }, { id: 'a2', name: 'Walls', percent: null, previousTarget: null, deviation: null, nextTarget: null }];
  const editor = (onSave = vi.fn().mockResolvedValue(undefined)) => {
    render(<TargetsEditor data={undefined} lines={lines} days={[]} day="" onDay={vi.fn()} choices={{ incidentCategories: [], weather: [], ppeStates: [] }} onSave={onSave} onBack={vi.fn()} />);
    return onSave;
  };

  it('shows last week\'s target and the gap, and saves only the targets typed', async () => {
    const onSave = editor();
    expect(screen.getByText(/Target last week 60%\. Done 55%\. Deviation -5%/)).toBeInTheDocument();
    const user = userEvent.setup({ delay: null });
    await user.type(screen.getByLabelText(/Target for next week, % \(Slab\)/), '70');
    await user.click(screen.getByRole('button', { name: 'Save section' }));
    expect(onSave).toHaveBeenCalledWith({ items: [{ id: 'a1', nextTarget: 70 }] });
  });

  it('refuses a target above 100', async () => {
    const onSave = editor();
    const user = userEvent.setup({ delay: null });
    await user.type(screen.getByLabelText(/Target for next week, % \(Walls\)/), '120');
    await user.click(screen.getByRole('button', { name: 'Save section' }));
    expect(screen.getByRole('alert')).toHaveTextContent('The target for Walls must be a number from 0 to 100.');
    expect(onSave).not.toHaveBeenCalled();
  });
});
