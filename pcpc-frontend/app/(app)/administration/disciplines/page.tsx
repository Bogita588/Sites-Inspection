'use client';

import Link from 'next/link';
import { useState } from 'react';

import { DisciplineDialog, type DisciplineValues } from '@/components/admin/DisciplineDialog';
import { Badge } from '@/components/ui/Badge';
import { EmptyState } from '@/components/ui/EmptyState';
import { NoAccess } from '@/components/ui/NoAccess';
import { ResponsiveList, type Column } from '@/components/ui/ResponsiveList';
import { LoadingBlock } from '@/components/ui/Spinner';
import { canDo } from '@/lib/portal';
import { useAllDisciplines, useDisciplineActions } from '@/lib/queries';
import { useSession } from '@/lib/session';
import { useSave } from '@/lib/use-save';
import type { ApiDiscipline } from '@/types/api';

export default function DisciplinesPage() {
  const { session } = useSession();
  const mayManage = canDo(session, 'settings:manage');
  const { data, isPending, isError, refetch } = useAllDisciplines({ enabled: mayManage });
  const actions = useDisciplineActions();
  const save = useSave();
  const [dialog, setDialog] = useState<'add' | ApiDiscipline | null>(null);

  if (!mayManage) return <NoAccess what="administration" />;

  const buttonsFor = (d: ApiDiscipline) => (
    <span className="flex flex-wrap gap-2">
      <button type="button" className="pcpc-btn pcpc-btn-secondary min-h-11 text-xs" onClick={() => setDialog(d)}>{`Edit ${d.name}`}</button>
      <button
        type="button"
        className="pcpc-btn pcpc-btn-secondary min-h-11 text-xs"
        onClick={() => void save(async () => void (await actions.update.mutateAsync({ id: d.id, isActive: d.isActive === false })), d.isActive === false ? 'Discipline offered again.' : 'Discipline no longer offered.')}
      >
        {d.isActive === false ? `Offer ${d.name} again` : `Stop offering ${d.name}`}
      </button>
    </span>
  );

  const columns: Column<ApiDiscipline>[] = [
    { header: 'Discipline', cell: (d) => <span className={d.isActive === false ? 'text-muted-foreground' : 'font-semibold'}>{d.name}</span> },
    { header: 'Code', cell: (d) => d.shortCode ?? '' },
    { header: 'May be PM', cell: (d) => (d.mayBePm === false ? 'No' : 'Yes') },
    { header: 'Offered', cell: (d) => (d.isActive === false ? <Badge>Not offered</Badge> : <Badge tone="success">Offered</Badge>) },
    { header: '', cell: (d) => buttonsFor(d) },
  ];

  return (
    <>
      <p className="text-sm"><Link href="/administration" className="text-info hover:underline">Administration</Link></p>
      <div className="mt-1 mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl md:text-2xl">Disciplines</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            What people and records are tagged with. A tag routes and filters; it never restricts who can see something. A discipline is never
            deleted, because records point at it: stop offering it instead.
          </p>
        </div>
        <button type="button" onClick={() => setDialog('add')} className="pcpc-btn pcpc-btn-primary min-h-11">Add discipline</button>
      </div>

      {isPending ? (
        <LoadingBlock label="Loading disciplines" />
      ) : isError ? (
        <EmptyState title="Could not load disciplines" action={<button type="button" className="pcpc-btn pcpc-btn-secondary" onClick={() => void refetch()}>Try again</button>}>
          Check your connection and try again.
        </EmptyState>
      ) : (
        <ResponsiveList
          label="Disciplines"
          rows={data}
          rowKey={(d) => d.id}
          columns={columns}
          renderCard={(d) => (
            <div className="space-y-2">
              <div className="flex items-start justify-between gap-3">
                <p className={d.isActive === false ? 'font-bold text-muted-foreground' : 'font-bold'}>{d.name}</p>
                {d.isActive === false ? <Badge>Not offered</Badge> : <Badge tone="success">Offered</Badge>}
              </div>
              <p className="text-sm text-muted-foreground">{[d.shortCode, d.mayBePm === false ? 'Cannot be PM' : 'May be PM'].filter(Boolean).join(' \u00b7 ')}</p>
              {buttonsFor(d)}
            </div>
          )}
        />
      )}

      {dialog && (
        <DisciplineDialog
          // A different discipline gets a fresh form, never the previous one's typing.
          key={dialog === 'add' ? 'add' : dialog.id}
          {...(dialog === 'add' ? {} : { discipline: dialog })}
          onClose={() => setDialog(null)}
          onConfirm={async (values: DisciplineValues) =>
            save(
              async () => {
                if (dialog === 'add') await actions.create.mutateAsync({ name: values.name, ...(values.shortCode ? { shortCode: values.shortCode } : {}), mayBePm: values.mayBePm });
                else await actions.update.mutateAsync({ id: dialog.id, name: values.name, shortCode: values.shortCode || null, mayBePm: values.mayBePm });
              },
              dialog === 'add' ? 'Discipline added.' : 'Discipline saved.',
            )
          }
        />
      )}
    </>
  );
}
