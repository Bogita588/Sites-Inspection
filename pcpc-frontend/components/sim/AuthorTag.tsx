import { formatDateTime, roleLabel } from '@/lib/format';

interface Person {
  fullName: string;
  role: string;
}

/**
 * Who wrote an entry, in what capacity, and when. Read-only: it comes from the record, so nobody can type it. Everyone who may read the
 * page sees it, the contractor included, because an instruction is only as clear as who gave it.
 */
export function AuthorTag({ person, at, forName, issuedBy, issuedAt }: { person: Person; at: string; forName?: string | undefined; issuedBy?: Person | undefined; issuedAt?: string | undefined }) {
  const role = person.role ? roleLabel(person.role) : '';
  return (
    <p className="mt-1.5 text-xs text-muted-foreground" data-testid="author-tag">
      {'Written by '}
      <span className="font-bold text-foreground">{person.fullName}</span>
      {role ? ` · ${role}` : ''}
      {` · ${formatDateTime(at)}`}
      {forName ? ` · for ${forName}` : ''}
      {issuedBy && issuedAt ? (
        <>
          {' · Issued by '}
          <span className="font-bold text-foreground">{issuedBy.fullName}</span>
          {`, ${formatDateTime(issuedAt)}`}
        </>
      ) : null}
    </p>
  );
}
