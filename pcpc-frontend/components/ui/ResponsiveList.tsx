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
  href?: (row: T) => string;
  onSelect?: (row: T) => void;
  renderCard: (row: T) => ReactNode;
  label: string;
}

/**
 * A table from 768px up, and a list of tappable cards below that.
 * Built for phones and tablets first; desktop is for the office.
 */
export function ResponsiveList<T>({
  rows,
  columns,
  rowKey,
  href,
  onSelect,
  renderCard,
  label,
}: Props<T>) {
  return (
    <>
      {/* Mobile Card Layout (< 768px) */}
      <ul aria-label={label} className="space-y-3 md:hidden">
        {rows.map((row) => (
          <li key={rowKey(row)}>
            {onSelect ? (
              <button
                type="button"
                onClick={() => onSelect(row)}
                className="pcpc-list-card w-full text-left cursor-pointer focus-visible:ring-2 focus-visible:ring-primary"
              >
                {renderCard(row)}
              </button>
            ) : href ? (
              <Link
                href={href(row)}
                className="pcpc-list-card block text-left cursor-pointer focus-visible:ring-2 focus-visible:ring-primary"
              >
                {renderCard(row)}
              </Link>
            ) : (
              <div className="pcpc-list-card">{renderCard(row)}</div>
            )}
          </li>
        ))}
      </ul>

      {/* Desktop / Tablet Table (>= 768px) */}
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
              <tr
                key={rowKey(row)}
                onClick={onSelect ? () => onSelect(row) : undefined}
                className={onSelect ? 'cursor-pointer' : undefined}
              >
                {columns.map((column, index) => (
                  <td key={column.header} data-numeric={column.numeric ? '' : undefined}>
                    {index === 0 && onSelect ? (
                      <span className="font-semibold text-primary underline-offset-2 hover:underline">
                        {column.cell(row)}
                      </span>
                    ) : index === 0 && href ? (
                      <Link
                        href={href(row)}
                        className="font-semibold text-primary underline-offset-2 hover:underline"
                      >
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
