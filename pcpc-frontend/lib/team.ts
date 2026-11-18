import type { ApiUser, OrganisationType } from '@/types/api';

/** The role a person is ticked with: their usual role when one is set, otherwise what suits their organisation. */
export function defaultProjectRole(person: Pick<ApiUser, 'usualRoleKey'>, organisationType: OrganisationType | undefined): string {
  if (person.usualRoleKey) return person.usualRoleKey;
  if (organisationType === 'client') return 'client_representative';
  if (organisationType === 'contractor') return 'contractor_representative';
  return 'consultant';
}

/** People whose name, email or organisation contains every word typed. */
export function matchesSearch(person: Pick<ApiUser, 'fullName' | 'email' | 'organisationName'>, search: string): boolean {
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const haystack = `${person.fullName} ${person.email} ${person.organisationName}`.toLowerCase();
  return words.every((word) => haystack.includes(word));
}
