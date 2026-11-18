/** Says how many records were saved in this sitting, while a "Save and add another" form stays open. Says nothing until the first one. */
export function SavedNote({ count, what }: { count: number; what: string }) {
  return (
    <p role="status" aria-live="polite" className="min-h-5 text-xs font-semibold text-success">
      {count > 0 ? `${count} ${what} saved in this sitting. Add the next one.` : ''}
    </p>
  );
}
