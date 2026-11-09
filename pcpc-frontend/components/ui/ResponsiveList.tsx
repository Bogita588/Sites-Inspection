import Link from 'next/link';
import type { ReactNode } from 'react';

export interface Column<T> {
  header: string;
  cell: (row: T) => ReactNode;
  /** Right-aligned monospace figures. */
  numeric?: boolean;
}

interface Props<T> {
  rows: T[];
  columns: Column<T>[];
  rowKey: (row: T) => string;
  /** Where a row leads. Omit for rows that are not links. */
  href?: (row: T) => string;
  /** How a row looks as a card on phones. */
  renderCard: (row: T) => ReactNode;
  label: string;
}

/**
 * A table from 768px up, and a list of tappable cards below that. Wide tables are miserable
 * on a phone, so phones never get one. Both views render the same rows.
 */
export function ResponsiveList<T>({ rows, columns, rowKey, href, renderCard, label }: Props<T>) {
  return (
    <>
      <ul aria-label={label} className="space-y-2 md:hidden">
        {rows.map((row) => (
          <li key={rowKey(row)}>
            {href ? (
              <Link href={href(row)} className="pcpc-list-card">
                {renderCard(row)}
              </Link>
            ) : (
              <div className="pcpc-list-card">{renderCard(row)}</div>
            )}
          </li>
        ))}
      </ul>

      <div className="pcpc-card hidden overflow-x-auto md:block">
        <table className="pcpc-table" aria-label={label}>
          <thead>
            <tr>
              {columns.map((column) => (
                <th key={column.header} data-numeric={column.numeric ? '' : undefined}>
                  {column.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={rowKey(row)}>
                {columns.map((column, index) => (
                  <td key={column.header} data-numeric={column.numeric ? '' : undefined}>
                    {index === 0 && href ? (
                      <Link href={href(row)} className="font-semibold text-primary underline-offset-2 hover:underline">
                        {column.cell(row)}
                      </Link>
                    ) : (
                      column.cell(row)
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
