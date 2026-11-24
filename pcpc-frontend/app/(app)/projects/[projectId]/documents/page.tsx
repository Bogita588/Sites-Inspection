'use client';

import { useMemo, useState } from 'react';

import { FolderFiles } from '@/components/documents/FolderFiles';
import { DocumentDialog } from '@/components/documents/DocumentDialog';
import { NewDocumentDialog } from '@/components/documents/NewDocumentDialog';
import { LoadFailed } from '@/components/inspection/PageStates';
import { Badge } from '@/components/ui/Badge';
import { EmptyState } from '@/components/ui/EmptyState';
import { NoAccess } from '@/components/ui/NoAccess';
import { ResponsiveList, type Column } from '@/components/ui/ResponsiveList';
import { LoadingBlock } from '@/components/ui/Spinner';
import { toDiscipline } from '@/lib/adapters';
import { buildDirectory } from '@/lib/directory';
import { DOCUMENT_CATEGORY_LABEL, formatDate } from '@/lib/format';
import { canDo } from '@/lib/portal';
import { useDisciplines, useDocuments, useMembers, useProject } from '@/lib/queries';
import { useSession } from '@/lib/session';
import type { ApiDocument, DocumentCategory } from '@/types/api';
import { useProjectId } from '@/lib/project-route';

export default function DocumentsPage() {
  const projectId = useProjectId();
  const { session } = useSession();
  const mayView = canDo(session, 'document:view', projectId);
  const mayUpload = canDo(session, 'document:upload', projectId);
  const mayManage = canDo(session, 'document:manage', projectId);

  const documents = useDocuments(projectId, { enabled: mayView });
  const project = useProject(projectId);
  const members = useMembers(projectId);
  const disciplinesQuery = useDisciplines();

  const [tab, setTab] = useState<'folders' | 'documents'>('folders');
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<'all' | DocumentCategory>('all');
  const [adding, setAdding] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);

  const disciplines = useMemo(() => (disciplinesQuery.data ?? []).map(toDiscipline), [disciplinesQuery.data]);
  const directory = useMemo(() => (project.data && members.data ? buildDirectory(members.data, project.data, session?.user) : undefined), [project.data, members.data, session?.user]);

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (documents.data ?? [])
      .filter((d) => (category === 'all' || d.category === category) && (!q || `${d.reference} ${d.title}`.toLowerCase().includes(q)))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }, [documents.data, search, category]);

  if (!mayView) return <NoAccess what="documents" />;

  const disciplineName = (d: ApiDocument) => disciplines.find((x) => x.id === d.disciplineId)?.name ?? '';
  const revisionBadge = (d: ApiDocument) =>
    d.currentRevision ? (
      <Badge tone="success">{d.currentRevision.revisionLabel ? `Rev ${d.currentRevision.revisionLabel}` : `Rev ${d.currentRevision.revisionNumber}`} &middot; approved</Badge>
    ) : (
      <Badge tone="warning">Awaiting approval</Badge>
    );

  const columns: Column<ApiDocument>[] = [
    { header: 'Reference', cell: (d) => <span className="pcpc-code font-bold">{d.reference}</span> },
    { header: 'Title', cell: (d) => <span className="font-semibold">{d.title}</span> },
    { header: 'Category', cell: (d) => DOCUMENT_CATEGORY_LABEL[d.category] },
    { header: 'Discipline', cell: disciplineName },
    { header: 'In force', cell: revisionBadge },
    { header: 'Updated', cell: (d) => formatDate(d.updatedAt) },
  ];

  const categories = Object.keys(DOCUMENT_CATEGORY_LABEL) as DocumentCategory[];

  const tabs = (
    <div role="tablist" aria-label="Docs" className="mb-4 flex gap-2">
      {([['folders', 'Folders'], ['documents', 'Drawings and documents']] as const).map(([key, label]) => (
        <button key={key} type="button" role="tab" aria-selected={tab === key} onClick={() => setTab(key)} className={`pcpc-btn min-h-11 ${tab === key ? 'pcpc-btn-primary' : ''}`}>{label}</button>
      ))}
    </div>
  );

  if (tab === 'folders') {
    return (
      <>
        <div className="mb-4">
          <h1 className="text-xl md:text-2xl">Docs</h1>
          <p className="mt-1 text-sm text-muted-foreground">Photos and files fill these folders by themselves as people attach them to records.</p>
        </div>
        {tabs}
        <FolderFiles projectId={projectId} canRemove={canDo(session, 'project:edit', projectId)} />
      </>
    );
  }

  return (
    <>
      {tabs}
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl md:text-2xl">Documents</h1>
          <p className="mt-1 text-sm text-muted-foreground">Drawings, specifications and reports. Only the approved revision is in force.</p>
        </div>
        {mayUpload && (
          <button type="button" onClick={() => setAdding(true)} className="pcpc-btn pcpc-btn-primary min-h-11">
            Add document
          </button>
        )}
      </div>

      <div className="mb-4 flex flex-wrap gap-2">
        <input type="search" enterKeyHint="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search reference or title" aria-label="Search documents" className="pcpc-input min-w-0 flex-1 basis-56" />
        <select value={category} onChange={(e) => setCategory(e.target.value as 'all' | DocumentCategory)} aria-label="Filter by category" className="pcpc-input w-auto">
          <option value="all">All categories</option>
          {categories.map((c) => (
            <option key={c} value={c}>{DOCUMENT_CATEGORY_LABEL[c]}</option>
          ))}
        </select>
      </div>

      {documents.isPending ? (
        <LoadingBlock label="Loading documents" />
      ) : documents.isError ? (
        <LoadFailed what="documents" onRetry={() => void documents.refetch()} />
      ) : rows.length === 0 ? (
        <EmptyState title={documents.data.length === 0 ? 'No documents yet' : 'No document matches'}>
          {documents.data.length === 0 ? (mayUpload ? 'Add the first document with the button above.' : 'Documents will appear here once someone adds them.') : 'Try a different search or category.'}
        </EmptyState>
      ) : (
        <ResponsiveList
          label="Documents"
          rows={rows}
          rowKey={(d) => d.id}
          columns={columns}
          onSelect={(d) => setOpenId(d.id)}
          renderCard={(d) => (
            <div className="space-y-2">
              <div className="flex items-start justify-between gap-3">
                <p className="font-bold">{d.title}</p>
                <span className="pcpc-code shrink-0">{d.reference}</span>
              </div>
              <p className="text-sm text-muted-foreground">{DOCUMENT_CATEGORY_LABEL[d.category]}{disciplineName(d) && <> &middot; {disciplineName(d)}</>}</p>
              <div className="flex flex-wrap items-center gap-2">
                {revisionBadge(d)}
                <span className="text-xs text-muted-foreground">Updated {formatDate(d.updatedAt)}</span>
              </div>
            </div>
          )}
        />
      )}

      {adding && <NewDocumentDialog projectId={projectId} disciplines={disciplines} onClose={() => setAdding(false)} onCreated={(id) => setOpenId(id)} />}
      {openId && <DocumentDialog projectId={projectId} documentId={openId} directory={directory} disciplines={disciplines} canUpload={mayUpload} canManage={mayManage} onClose={() => setOpenId(null)} />}
    </>
  );
}
