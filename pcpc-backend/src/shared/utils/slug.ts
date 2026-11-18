const MAX_SLUG_LENGTH = 80;

/** A project name as a web address: "Kilimani Primary School (Phase 2)" becomes "kilimani-primary-school-phase-2". */
export function slugify(name: string): string {
  const base = name
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, MAX_SLUG_LENGTH)
    .replace(/-+$/g, '');
  return base || 'project';
}
