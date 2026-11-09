import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { ResponsiveList, type Column } from '@/components/ui/ResponsiveList';

interface Row {
  id: string;
  name: string;
  amount: string;
}
const rows: Row[] = [
  { id: 'a', name: 'Alpha', amount: '1,000' },
  { id: 'b', name: 'Beta', amount: '2,500' },
];
const columns: Column<Row>[] = [
  { header: 'Name', cell: (r) => r.name },
  { header: 'Amount', cell: (r) => r.amount, numeric: true },
];

function setup(withLinks: boolean) {
  return render(
    <ResponsiveList
      label="Things"
      rows={rows}
      rowKey={(r) => r.id}
      columns={columns}
      href={withLinks ? (r) => `/things/${r.id}` : undefined}
      renderCard={(r) => <span>{r.name} card</span>}
    />,
  );
}

describe('ResponsiveList', () => {
  it('renders the same rows as a phone card list and as a table', () => {
    setup(true);
    const cards = screen.getByRole('list', { name: 'Things' });
    expect(within(cards).getAllByRole('listitem')).toHaveLength(2);
    expect(within(cards).getByText('Alpha card')).toBeInTheDocument();

    const table = screen.getByRole('table', { name: 'Things' });
    expect(within(table).getAllByRole('row')).toHaveLength(3); // header + 2 rows
    expect(within(table).getByText('2,500')).toBeInTheDocument();
  });

  it('shows the tablet-and-up table only from the md breakpoint, and the phone list only below it', () => {
    setup(false);
    expect(screen.getByRole('list', { name: 'Things' })).toHaveClass('md:hidden');
    expect(screen.getByRole('table', { name: 'Things' }).parentElement).toHaveClass('hidden', 'md:block');
  });

  it('turns rows into links to the right place in both views', () => {
    setup(true);
    const hrefs = screen.getAllByRole('link').map((link) => link.getAttribute('href'));
    expect(hrefs).toEqual(['/things/a', '/things/b', '/things/a', '/things/b']);
  });

  it('right-aligns numeric columns', () => {
    setup(false);
    const table = screen.getByRole('table', { name: 'Things' });
    expect(within(table).getByRole('columnheader', { name: 'Amount' })).toHaveAttribute('data-numeric');
  });
});
