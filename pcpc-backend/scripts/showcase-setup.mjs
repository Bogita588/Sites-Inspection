/* global process, console, fetch, Buffer */
// Sets up a showcase: a demo project, one account per role, and a small realistic story of records.
// Run it with deploy/showcase.sh (which asks for the details and runs this inside the tools container).
//
// What it makes, all clearly named "Showcase":
//   * two organisations (a contractor and a client) next to PLENG
//   * the project PRJ-SHOW-001 with those three organisations
//   * five people (project manager, consultant, clerk of works, contractor, client), each with a generated password that is
//     printed ONCE at the end. The main consultant is a system-wide role with no project: add one with
//     ./create-admin.sh main_consultant (see SHOWCASE.md)
//   * two inspections: one closed (with who was present) and one open; observations from each side, labelled by source;
//     instructions of different types at different stages, one taken all the way through verification, with a clarification
//     thread; and, with --with-files, a document and photos
//   * with --with-files: a specification (for the contractor), a progress summary (for the client), and photos
//
// It does nothing if the project or any of the six email addresses already exist.
import { randomBytes, randomUUID } from 'node:crypto';
import { crc32, deflateSync } from 'node:zlib';

const API = (process.env.SHOWCASE_API ?? 'http://api:5000/api/v1').replace(/\/+$/, '');
const APP_URL = (process.env.APP_URL ?? 'https://sites-inspection.pleng.net').replace(/\/+$/, '');
const REFERENCE = process.env.SHOWCASE_REFERENCE ?? 'PRJ-SHOW-001';
const TAG = process.env.SHOWCASE_TAG ?? '';
const WITH_FILES = process.argv.includes('--with-files') || process.env.WITH_FILES === '1';

function need(name) {
  const value = process.env[name]?.trim();
  if (!value) {
    console.error(`Missing ${name}.`);
    process.exit(2);
  }
  return value;
}
const ADMIN_EMAIL = need('ADMIN_EMAIL');
const ADMIN_PASSWORD = need('ADMIN_PASSWORD');
const BASE_EMAIL = need('BASE_EMAIL');
if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(BASE_EMAIL)) {
  console.error('BASE_EMAIL must look like you@example.com');
  process.exit(2);
}

/* ------------------------------ a small API client ------------------------------ */

class Actor {
  constructor(label) {
    this.label = label;
    this.cookies = new Map();
  }

  async call(method, path, body, accept = [200, 201]) {
    const headers = { 'x-csrf-protection': '1', accept: 'application/json' };
    if (body !== undefined) headers['content-type'] = 'application/json';
    if (this.cookies.size > 0) headers.cookie = [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; ');
    const response = await fetch(`${API}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    for (const line of response.headers.getSetCookie?.() ?? []) {
      const [pair] = line.split(';');
      const index = pair.indexOf('=');
      const name = pair.slice(0, index).trim();
      const value = pair.slice(index + 1).trim();
      if (value === '' || /expires=Thu, 01 Jan 1970/i.test(line)) this.cookies.delete(name);
      else this.cookies.set(name, value);
    }
    const text = await response.text();
    let json = null;
    try {
      json = JSON.parse(text);
    } catch {
      /* not JSON */
    }
    if (!accept.includes(response.status)) {
      const detail = json?.error?.message ?? text.slice(0, 200);
      const fields = (json?.error?.details ?? []).map((d) => `${d.field ?? ''} ${d.message ?? ''}`.trim()).join('; ');
      throw new Error(`${this.label}: ${method} ${path} -> HTTP ${response.status}: ${detail}${fields ? ` (${fields})` : ''}`);
    }
    return json?.data;
  }

  async login(email, password) {
    await this.call('POST', '/auth/login', { email, password });
    return this;
  }
}

/* --------------------------------- small helpers -------------------------------- */

const day = (offset) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
const password = () => randomBytes(12).toString('base64url'); // 16 characters
let stepNumber = 0;
const TOTAL = WITH_FILES ? 13 : 11;
async function step(title, work) {
  stepNumber += 1;
  process.stdout.write(`[${String(stepNumber).padStart(2)}/${TOTAL}] ${title} ... `);
  const result = await work();
  console.log('ok');
  return result;
}

function pdfBytes() {
  return Buffer.from('%PDF-1.1\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n');
}
function pngBytes(width = 320, height = 200, [r, g, b] = [196, 120, 70]) {
  const row = Buffer.concat([Buffer.from([0]), Buffer.from(Array.from({ length: width }, () => [r, g, b]).flat())]);
  const raw = Buffer.concat(Array.from({ length: height }, () => row));
  const chunk = (type, data) => {
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(Buffer.concat([Buffer.from(type), data])) >>> 0);
    return Buffer.concat([length, Buffer.from(type), data, crc]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', header), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

async function attach(actor, projectId, entityType, entityId, filename, mimeType, bytes) {
  const registered = await actor.call('POST', `/projects/${projectId}/attachments`, { entityType, entityId, filename, mimeType, sizeBytes: bytes.length, clientId: randomUUID() });
  if (registered.upload) {
    const put = await fetch(registered.upload.url, { method: registered.upload.method, headers: registered.upload.headers, body: bytes });
    if (!put.ok) throw new Error(`The file could not be stored (HTTP ${put.status}). Is file storage set up? Run scripts/storage-selftest.mjs.`);
  }
  return actor.call('POST', `/projects/${projectId}/attachments/${registered.attachment.id}/confirm`);
}

/* ------------------------------------ the plan ----------------------------------- */

const [local, domain] = BASE_EMAIL.split('@');
const PEOPLE = [
  { key: 'pm', title: 'Project manager', name: 'Showcase PM', role: 'project_manager', team: 'consultant' },
  { key: 'consultant', title: 'Consultant', name: 'Showcase Consultant', role: 'consultant', team: 'consultant' },
  // The clerk of works is the client's eyes on site: they belong to the client's organisation and report to the project manager.
  { key: 'cow', title: 'Clerk of works', name: 'Showcase Clerk of Works', role: 'clerk_of_works', team: 'client' },
  { key: 'contractor', title: 'Contractor representative', name: 'Showcase Contractor Rep', role: 'contractor_representative', team: 'contractor' },
  { key: 'client', title: 'Client representative', name: 'Showcase Client Rep', role: 'client_representative', team: 'client' },
].map((person) => ({ ...person, email: `${local}+${person.key}${TAG}@${domain}`.toLowerCase(), password: password() }));

console.log(`Showcase set-up against ${API}\n`);
const admin = new Actor('administrator');
await step('sign in as the administrator', () => admin.login(ADMIN_EMAIL, ADMIN_PASSWORD));

await step('check nothing is set up yet', async () => {
  const projects = await admin.call('GET', '/projects?limit=200');
  if (projects.some((p) => p.reference.toLowerCase() === REFERENCE.toLowerCase())) {
    throw new Error(`The project ${REFERENCE} already exists. Nothing was changed. To make a second showcase, set SHOWCASE_REFERENCE (and SHOWCASE_TAG).`);
  }
  const users = await admin.call('GET', '/users?limit=200');
  const taken = PEOPLE.filter((p) => users.some((u) => u.email.toLowerCase() === p.email));
  if (taken.length > 0) throw new Error(`These addresses already have accounts: ${taken.map((p) => p.email).join(', ')}. Nothing was changed. Set SHOWCASE_TAG (for example 2) to use different ones.`);
});

const orgs = await step('organisations', async () => {
  const existing = await admin.call('GET', '/organisations?limit=200');
  const pleng = existing.find((o) => o.type === 'pleng');
  if (!pleng) throw new Error('No PLENG organisation exists yet. Create it first (Administration, Organisations).');
  const find = async (name, type) => existing.find((o) => o.name.toLowerCase() === name.toLowerCase()) ?? admin.call('POST', '/organisations', { name, type });
  return { consultant: pleng, contractor: await find('Showcase Builders Ltd', 'contractor'), client: await find('Showcase Client Ltd', 'client') };
});

const project = await step(`project ${REFERENCE}`, () =>
  admin.call('POST', '/projects', { reference: REFERENCE, name: 'Showcase Office Block', locationText: 'Nairobi', lifecyclePhase: 'implementation', description: 'Demonstration project with made-up data.' }));

const projectOrgs = await step('attach the three organisations to the project', async () => ({
  consultant: await admin.call('POST', `/projects/${project.id}/organisations`, { organisationId: orgs.consultant.id, projectRole: 'consultant' }),
  contractor: await admin.call('POST', `/projects/${project.id}/organisations`, { organisationId: orgs.contractor.id, projectRole: 'contractor' }),
  client: await admin.call('POST', `/projects/${project.id}/organisations`, { organisationId: orgs.client.id, projectRole: 'client' }),
}));

await step('create the five accounts and put each on the project', async () => {
  for (const person of PEOPLE) {
    const invited = await admin.call('POST', '/users', { organisationId: orgs[person.team].id, email: person.email, fullName: person.name });
    person.id = invited.user.id;
    await new Actor(person.title).call('POST', '/auth/accept-invite', { token: invited.invite.token, password: person.password });
    await admin.call('POST', `/projects/${project.id}/members`, { userId: person.id, roleKey: person.role, projectOrganisationId: projectOrgs[person.team].id });
  }
});

const who = {};
await step('sign in as each of the five', async () => {
  for (const person of PEOPLE) who[person.key] = await new Actor(person.title).login(person.email, person.password);
});
const id = (key) => PEOPLE.find((p) => p.key === key).id;
const P = `/projects/${project.id}`;

await step('inspection: opened by the clerk of works, written on, closed by the project manager', async () => {
  const opened = await who.cow.call('POST', `${P}/site-visits`, { visitType: 'stage_inspection', purpose: 'Pre-pour inspection of the Level 3 slab reinforcement', locationText: 'Level 3, Grid B3-B5', constructionStage: 'Superstructure' });
  await who.cow.call('POST', `${P}/sim/${opened.id}/entries`, {
    observations: [{ description: 'Level 3 slab formwork is complete and the reinforcement inspection has been held. The pour is planned for next week.', locationText: 'Level 3', visibility: 'all_parties' }],
  });
  await who.contractor.call('POST', `${P}/sim/${opened.id}/entries`, {
    observations: [{ description: 'Reinforcement for the Level 3 slab has been delivered and stored on timber bearers.', locationText: 'Level 3 store', visibility: 'all_parties' }],
  });
  await who.pm.call('POST', `${P}/site-visits/${opened.id}/close`, { attendedUserIds: [id('pm'), id('consultant'), id('cow')] });
  return opened;
});

const visit = await step('inspection: one still open, with observations and instructions of different types', async () => {
  const opened = await who.consultant.call('POST', `${P}/site-visits`, { visitType: 'routine', purpose: 'Routine inspection of the Level 3 columns', locationText: 'Level 3', constructionStage: 'Superstructure' });
  await who.consultant.call('POST', `${P}/sim/${opened.id}/entries`, {
    observations: [
      { ref: 'o1', description: 'Honeycombing visible at the base of column C4', locationText: 'Column C4, Level 3', disciplineKey: 'civil_structural', visibility: 'all_parties' },
      { description: 'Rebar cover looks below specification at the slab edge. To be measured before raising anything.', locationText: 'Slab edge, Level 3', disciplineKey: 'civil_structural', visibility: 'internal' },
    ],
    instructions: [
      { ref: 'i1', title: 'Break out and repair the honeycombed concrete at column C4', body: 'Break out the defective concrete to sound material, clean, and repair with non-shrink structural grout. Submit photographs before and after.', instructionType: 'defect_rectification', dueDate: day(7), disciplineKey: 'civil_structural', observationRef: 'o1', assignedProjectOrganisationId: projectOrgs.contractor.id, issueNow: true },
      { title: 'Increase the slab thickness on the east bay to 200 mm', body: 'Revised detail S-104 rev B applies. Submit a revised quantity for the quantity surveyor.', instructionType: 'design_change', dueDate: day(14), disciplineKey: 'civil_structural', assignedProjectOrganisationId: projectOrgs.contractor.id, issueNow: true },
      { title: 'Install edge protection on the Level 3 perimeter', body: 'Edge protection to the full perimeter before any further slab work.', instructionType: 'hse_compliance', dueDate: day(2), assignedProjectOrganisationId: projectOrgs.contractor.id, issueNow: true },
      { title: 'Draft: confirm the curing regime for the Level 3 slab', body: 'Still being written. Not yet issued.', instructionType: 'quality_testing', dueDate: day(10), issueNow: false },
    ],
  });
  return opened;
});

await step('instruction: acknowledged, with a clarification thread, then finished, verified on site and closed', async () => {
  const list = await who.consultant.call('GET', `${P}/instructions?limit=50`);
  const target = list.find((item) => item.title.startsWith('Break out and repair'));
  await who.contractor.call('POST', `${P}/instructions/${target.id}/transitions`, { to: 'acknowledged' });
  await who.contractor.call('POST', `${P}/instructions/${target.id}/responses`, { kind: 'clarification_request', body: 'Please confirm the grout strength required for the repair.' });
  await who.consultant.call('POST', `${P}/instructions/${target.id}/responses`, { kind: 'clarification_reply', body: 'Minimum 40 MPa at 28 days, non-shrink. Cure for 7 days.' });
  await who.contractor.call('POST', `${P}/instructions/${target.id}/transitions`, { to: 'in_progress' });
  return target;
});

await step('a second instruction taken all the way: finished, verified on site by the clerk of works, closed by the project manager', async () => {
  const list = await who.consultant.call('GET', `${P}/instructions?limit=50`);
  const target = list.find((item) => item.title.startsWith('Install edge protection'));
  await who.contractor.call('POST', `${P}/instructions/${target.id}/transitions`, { to: 'acknowledged' });
  await who.contractor.call('POST', `${P}/instructions/${target.id}/transitions`, { to: 'in_progress' });
  await who.contractor.call('POST', `${P}/instructions/${target.id}/transitions`, { to: 'submitted_for_verification', comment: 'Edge protection is installed on all four sides.' });
  if (WITH_FILES) {
    await attach(who.cow, project.id, 'instruction', target.id, 'edge-protection-checked.png', 'image/png', pngBytes());
    await who.cow.call('POST', `${P}/instructions/${target.id}/transitions`, { to: 'site_verified', comment: 'Checked on site: continuous, secured and toe-boarded on all four sides.' });
    await who.pm.call('POST', `${P}/instructions/${target.id}/transitions`, { to: 'completed', comment: 'Accepted.' });
  }
});

if (WITH_FILES) {
  await step('documents: a specification and a client summary, with files, approved', async () => {
    const created = await who.consultant.call('POST', `${P}/documents`, { category: 'specification', title: 'Concrete works specification', revisionLabel: 'A', disciplineKey: 'civil_structural', visibility: 'contractor' });
    const revision = created.revisions[0];
    await attach(who.consultant, project.id, 'document_revision', revision.id, 'concrete-works-specification.pdf', 'application/pdf', pdfBytes());
    await who.consultant.call('POST', `${P}/documents/${created.id}/revisions/${revision.id}/decision`, { decision: 'approve', comment: 'Checked against the structural drawings.' });
    const summary = await who.consultant.call('POST', `${P}/documents`, { category: 'other', title: 'Monthly progress summary for the client', revisionLabel: 'A', visibility: 'client' });
    const summaryRevision = summary.revisions[0];
    await attach(who.consultant, project.id, 'document_revision', summaryRevision.id, 'progress-summary.pdf', 'application/pdf', pdfBytes());
    await who.consultant.call('POST', `${P}/documents/${summary.id}/revisions/${summaryRevision.id}/decision`, { decision: 'approve', comment: 'Approved for the client.' });
  });
  await step('photo: evidence on an observation', async () => {
    const page = await who.consultant.call('GET', `${P}/sim/${visit.id}`);
    await attach(who.consultant, project.id, 'observation', page.entries.observations[0].id, 'column-c4-honeycombing.png', 'image/png', pngBytes());
  });
}

console.log(`\n${'='.repeat(78)}\nSHOWCASE READY. Sign in at ${APP_URL}/login\n${'='.repeat(78)}`);
console.log('\nCOPY THESE NOW. The passwords are shown once and are stored nowhere else.\n');
const width = Math.max(...PEOPLE.map((p) => p.title.length));
const emailWidth = Math.max(...PEOPLE.map((p) => p.email.length));
for (const p of PEOPLE) console.log(`  ${p.title.padEnd(width)}  ${p.email.padEnd(emailWidth)}  ${p.password}`);
console.log(`\nProject: ${REFERENCE} Showcase Office Block${WITH_FILES ? ' (with documents, photos and a verified instruction)' : ' (no files: storage was not used, so no instruction is taken through site verification)'}`);
console.log('Everything on the SIM is shared with all parties except one internal observation and one draft instruction, which stay with PLENG. The client only reads.');
console.log('For a main consultant (who sees every project), run ./create-admin.sh main_consultant on the server.');
console.log('After the showcase, disable these accounts in Administration, People.\n');
