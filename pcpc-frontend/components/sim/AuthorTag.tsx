import { formatDateTime, roleLabel } from '@/lib/format';

interface Person {
  fullName: string;
  role: string;
}

/** One line of the block: the label, the person's real name in bold, then their role and when. */
function Line({ label, person, at, extra }: { label: string; person: Person; at: string; extra?: string | undefined }) {
  const role = person.role ? roleLabel(person.role) : '';
  return (
    <p>
      {`${label} `}
      <span className="font-bold text-foreground">{person.fullName}</span>
      {role ? ` · ${role}` : ''}
      {` · ${formatDateTime(at)}`}
      {extra ? ` · ${extra}` : ''}
    </p>
  );
}

/**
 * Who is behind an entry, by real name, in what capacity, and when: one line for who wrote it and, for an instruction, one for who issued
 * it. Read-only: it comes from the record, so nobody can type it. Everyone who may read the page sees it, the contractor included, because
 * an instruction is only as clear as who gave it. A suggestion says "Suggested by".
 */
export function AuthorTag({ person, at, forName, issuedBy, issuedAt, label = 'Written by' }: { person: Person; at: string; forName?: string | undefined; issuedBy?: Person | undefined; issuedAt?: string | undefined; label?: string }) {
  return (
    <div className="mt-2 space-y-0.5 text-sm text-muted-foreground" data-testid="author-tag">
      <Line label={label} person={person} at={at} extra={forName ? `for ${forName}` : undefined} />
      {issuedBy && issuedAt ? <Line label="Issued by" person={issuedBy} at={issuedAt} /> : null}
    </div>
  );
}
