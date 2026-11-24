import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { FilterSheet } from '@/components/ui/FilterSheet';

function screenWidth(matches: boolean) {
  vi.stubGlobal('matchMedia', (query: string) => ({ matches, media: query, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
}
afterEach(() => vi.unstubAllGlobals());

const fields = (
  <>
    <label>
      Person <select><option>Anyone</option></select>
    </label>
    <label>
      Project <select><option>Any project</option></select>
    </label>
  </>
);

describe('filters on a tablet or larger', () => {
  it('stay where they are, with no extra button', () => {
    screenWidth(true);
    render(<FilterSheet activeCount={2}>{fields}</FilterSheet>);
    expect(screen.getByLabelText('Person')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /filters/i })).toBeNull();
  });

  it('are also inline where the screen cannot be measured', () => {
    render(<FilterSheet activeCount={0}>{fields}</FilterSheet>);
    expect(screen.getByLabelText('Project')).toBeInTheDocument();
  });
});

describe('filters on a phone', () => {
  it('collapse into one Filters button, with a count of those in use', () => {
    screenWidth(false);
    render(<FilterSheet activeCount={3}>{fields}</FilterSheet>);
    expect(screen.getByRole('button', { name: 'Filters (3)' })).toBeInTheDocument();
    expect(screen.queryByLabelText('Person')).toBeNull();
  });

  it('open in a sheet, and Done closes it', async () => {
    screenWidth(false);
    const user = userEvent.setup({ delay: null });
    render(<FilterSheet activeCount={0}>{fields}</FilterSheet>);
    await user.click(screen.getByRole('button', { name: 'Filters' }));
    expect(screen.getByRole('dialog', { name: 'Filters' })).toBeInTheDocument();
    expect(screen.getByLabelText('Person')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Done' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByLabelText('Person')).toBeNull();
  });

  it('close on Escape too', async () => {
    screenWidth(false);
    const user = userEvent.setup({ delay: null });
    render(<FilterSheet activeCount={0}>{fields}</FilterSheet>);
    await user.click(screen.getByRole('button', { name: 'Filters' }));
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
