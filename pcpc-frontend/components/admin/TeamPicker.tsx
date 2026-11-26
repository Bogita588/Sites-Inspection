'use client';

import { useMemo, useState } from 'react';

import { Badge } from '@/components/ui/Badge';
import { LoadingBlock } from '@/components/ui/Spinner';
import { ASSIGNABLE_ROLES, ORG_ROLE_LABEL, ORG_TYPE_LABEL, roleLabel } from '@/lib/format';
import { useAddTeam, useOrganisations, useUsers } from '@/lib/queries';
import { defaultProjectRole, matchesSearch } from '@/lib/team';
import { useSave } from '@/lib/use-save';
import type { ApiUser, OrganisationRole, OrganisationType, TeamResult } from '@/types/api';

/**
 * Tick the people who work on a project. They are listed by organisation and can be searched. Each is ticked with their usual role,
 * which can be changed for this project. Their organisations join the project by themselves, so nobody sets those up first.
 */
export function TeamPicker({
  projectId,
  alreadyOnProject,
  submitLabel = 'Add to project',
  secondaryLabel = 'Cancel',
  onSecondary,
  onDone,
  onAddOnSite,
}: {
  projectId: string;
  /** Ids of people already on the project: shown, but not tickable. */
  alreadyOnProject: ReadonlySet<string>;
  submitLabel?: string;
  secondaryLabel?: string;
  onSecondary: () => void;
  onDone: (result: TeamResult) => void;
  /** When given, a button at the top for someone who is not registered yet: add them on site, with an invitation. */
  onAddOnSite?: () => void;
}) {
  const save = useSave();
  const users = useUsers();
  const organisations = useOrganisations();
  const addTeam = useAddTeam(projectId);
  const [search, setSearch] = useState('');
  const [ticked, setTicked] = useState<Record<string, string>>({});
  const [otherRoles, setOtherRoles] = useState<Record<string, OrganisationRole>>({});
  const [saving, setSaving] = useState(false);

  const typeOf = useMemo(() => new Map((organisations.data ?? []).map((o) => [o.id, o.type] as const)), [organisations.data]);
  const people = useMemo(() => (users.data ?? []).filter((u) => u.status !== 'disabled'), [users.data]);
  const groups = useMemo(() => {
    const byOrganisation = new Map<string, { id: string; name: string; people: ApiUser[] }>();
    for (const person of people.filter((p) => matchesSearch(p, search))) {
      const group = byOrganisation.get(person.organisationId) ?? { id: person.organisationId, name: person.organisationName, people: [] };
      group.people.push(person);
      byOrganisation.set(person.organisationId, group);
    }
    return [...byOrganisation.values()].sort((a, b) => a.name.localeCompare(b.name));
  }, [people, search]);

  const tickedIds = Object.keys(ticked);
  const toggle = (person: ApiUser) =>
    setTicked((current) => {
      if (current[person.id]) {
        return Object.fromEntries(Object.entries(current).filter(([id]) => id !== person.id));
      }
      return { ...current, [person.id]: defaultProjectRole(person, typeOf.get(person.organisationId)) };
    });

  // An organisation of another kind needs its role on this project chosen, but only when someone from it is ticked.
  // A beneficiary representative's organisation is always a beneficiary, so it is not asked.
  const otherOrganisationsTicked = [...new Set(people.filter((p) => ticked[p.id] && ticked[p.id] !== 'beneficiary_representative' && typeOf.get(p.organisationId) === 'other').map((p) => p.organisationId))];

  async function submit() {
    if (saving || tickedIds.length === 0) return;
    setSaving(true);
    try {
      let result: TeamResult | null = null;
      const organisationRoles = Object.fromEntries(otherOrganisationsTicked.map((id) => [id, otherRoles[id] ?? 'consultant' as OrganisationRole]));
      await save(
        async () => {
          result = await addTeam.mutateAsync({
            people: tickedIds.map((userId) => ({ userId, roleKey: ticked[userId]! })),
            ...(otherOrganisationsTicked.length > 0 ? { organisationRoles } : {}),
          });
        },
        'The team has been added.',
      );
      if (result) onDone(result);
    } catch {
      // The reason was shown. Everything ticked stays ticked.
    } finally {
      setSaving(false);
    }
  }

  if (users.isPending || organisations.isPending) return <LoadingBlock label="Loading people" />;
  if (users.isError) {
    return (
      <div>
        <p className="text-sm">The list of people could not be loaded. You can add people from the Team page.</p>
        <div className="mt-5 flex justify-end border-t border-border pt-4">
          <button type="button" onClick={onSecondary} className="pcpc-btn pcpc-btn-primary min-h-11">{secondaryLabel}</button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {onAddOnSite && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-muted/40 p-3">
          <p className="text-sm">Not on the list yet? Register them now and hand over their invitation.</p>
          <button type="button" onClick={onAddOnSite} className="pcpc-btn pcpc-btn-secondary min-h-11">Add person on site</button>
        </div>
      )}
      <label className="block">
        <span className="pcpc-eyebrow mb-1 block">Search people</span>
        <input type="search" enterKeyHint="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Name, email or organisation" className="pcpc-input" autoComplete="off" />
      </label>

      <div className="max-h-[50vh] space-y-4 overflow-y-auto pr-1" aria-label="People">
        {groups.length === 0 && <p className="py-4 text-sm text-muted-foreground">{people.length === 0 ? 'No one has been invited yet. Invite people under Administration, People.' : 'No one matches that search.'}</p>}
        {groups.map((group) => {
          const type = typeOf.get(group.id) as OrganisationType | undefined;
          const needsRole = otherOrganisationsTicked.includes(group.id);
          return (
            <section key={group.id} aria-label={group.name}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-bold">{group.name} {type && <span className="text-xs font-normal text-muted-foreground">{ORG_TYPE_LABEL[type]}</span>}</h3>
                {needsRole && (
                  <label className="flex items-center gap-2 text-xs">
                    <span>Their role on this project</span>
                    <select value={otherRoles[group.id] ?? 'consultant'} onChange={(e) => setOtherRoles((c) => ({ ...c, [group.id]: e.target.value as OrganisationRole }))} className="pcpc-input h-11 w-auto py-0 text-xs">
                      {(Object.keys(ORG_ROLE_LABEL) as OrganisationRole[]).map((r) => (
                        <option key={r} value={r}>{ORG_ROLE_LABEL[r]}</option>
                      ))}
                    </select>
                  </label>
                )}
              </div>
              <ul className="mt-1 divide-y divide-border rounded-md border border-border">
                {group.people.map((person) => {
                  const onIt = alreadyOnProject.has(person.id);
                  const isTicked = Boolean(ticked[person.id]);
                  return (
                    <li key={person.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2">
                      <label className="flex min-h-11 min-w-0 flex-1 cursor-pointer items-center gap-3">
                        <input type="checkbox" checked={isTicked || onIt} disabled={onIt} onChange={() => toggle(person)} className="size-5 shrink-0" aria-label={person.fullName} />
                        <span className="min-w-0">
                          <span className="block truncate text-sm font-semibold">{person.fullName}</span>
                          <span className="block truncate text-xs text-muted-foreground">{person.email}{person.status === 'invited' ? ' · invited' : ''}</span>
                        </span>
                      </label>
                      {onIt ? (
                        <Badge>On this project</Badge>
                      ) : isTicked ? (
                        <select
                          aria-label={`Role of ${person.fullName}`}
                          value={ticked[person.id]}
                          onChange={(e) => setTicked((c) => ({ ...c, [person.id]: e.target.value }))}
                          className="pcpc-input h-11 w-auto py-0 text-xs"
                        >
                          {ASSIGNABLE_ROLES.map((r) => (
                            <option key={r.key} value={r.key}>{r.label}</option>
                          ))}
                        </select>
                      ) : person.usualRoleKey ? (
                        <span className="text-xs text-muted-foreground">{roleLabel(person.usualRoleKey)}</span>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-4">
        <p className="text-sm text-muted-foreground" aria-live="polite">{tickedIds.length === 0 ? 'No one ticked yet' : `${tickedIds.length} ticked`}</p>
        <div className="flex gap-2">
          <button type="button" onClick={onSecondary} className="pcpc-btn pcpc-btn-secondary min-h-11">{secondaryLabel}</button>
          <button type="button" onClick={() => void submit()} disabled={saving || tickedIds.length === 0} className="pcpc-btn pcpc-btn-primary min-h-11 disabled:opacity-60">
            {saving ? 'Adding…' : tickedIds.length > 0 ? `${submitLabel} (${tickedIds.length})` : submitLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
