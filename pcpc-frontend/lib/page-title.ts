export const PRODUCT = 'Pleng Project Control';

const SECTION: Record<string, string> = {
  sim: 'Site Instruction Book',
  observations: 'Observations',
  instructions: 'Instructions',
  suggestions: 'Suggestions',
  progress: 'Progress and time',
  reports: 'Reports',
  documents: 'Documents',
  team: 'Team',
};
const ADMIN: Record<string, string> = {
  audit: 'Audit log',
  disciplines: 'Disciplines',
  emails: 'Email log',
  organisations: 'Organisations',
  projects: 'Projects',
  settings: 'Settings',
  users: 'People',
};

/**
 * The name a page gives the browser tab, a history entry and a screen reader (WCAG 2.4.2): what the page is, then which project, then the
 * product. Worked out from the address in one place, so every page has one and the wording stays consistent.
 */
export function pageTitle(pathname: string, project?: { name: string; reference: string } | null): string {
  const parts = pathname.split('/').filter(Boolean);
  const [first, second, third, fourth] = parts;
  let page = PRODUCT;
  if (first === 'projects' && !second) page = 'Projects';
  else if (first === 'projects') {
    if (!third) page = 'Overview';
    else if (third === 'progress' && fourth === 'instructions') page = 'Instructions to work through';
    else if (third === 'progress' && fourth) page = 'Progress report';
    else if (third === 'reports' && fourth) page = 'Report';
    else if (third === 'sim' && fourth) page = 'Inspection page';
    else page = SECTION[third] ?? 'Project';
  } else if (first === 'calendar') page = 'Calendar';
  else if (first === 'oversight') page = 'Management';
  else if (first === 'account') page = 'My account';
  else if (first === 'administration') page = second ? (ADMIN[second] ?? 'Administration') : 'Administration';
  const where = first === 'projects' && second && project ? project.name : null;
  return [page, where, page === PRODUCT ? null : PRODUCT].filter(Boolean).join(' · ');
}
