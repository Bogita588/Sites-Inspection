/** Removes storage-only fields before a record is sent to a client. */
export function publicRecord<T extends object>(row: T): Omit<T, 'deletedAt'> {
  return Object.fromEntries(Object.entries(row).filter(([key]) => key !== 'deletedAt')) as Omit<T, 'deletedAt'>;
}
