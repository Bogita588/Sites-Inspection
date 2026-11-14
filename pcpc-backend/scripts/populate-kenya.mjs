/* global process, console, fetch, Buffer, setTimeout */
// Populates a LOCAL PCPC with a realistic Kenyan story, through the real API (so every rule, reference number and audit entry is real).
//   PLENG: 5 architects, 6 engineers (structural, civil, mechanical, electrical, quantity surveyor), 2 project managers, 3 clerks of works
//   6 foundations/trusts (clients), 7 contractors, 20 projects (schools, hospitals, water, shelters) at every stage of the workflow
// Run (API and local file storage running):
//   ADMIN_EMAIL=... ADMIN_PASSWORD=... node --env-file=.env scripts/populate-kenya.mjs [--no-files]
// All made-up people share one password (DEMO_PASSWORD, default below). NEVER run this against the live server.
import { randomUUID } from 'node:crypto';
import { crc32, deflateSync } from 'node:zlib';

const API = (process.env.POP_API ?? `http://localhost:${process.env.PORT ?? 5000}/api/v1`).replace(/\/+$/, '');
if (!/localhost|127\.0\.0\.1/.test(API)) {
  console.error(`Refusing to populate ${API}. This script is for local development only.`);
  process.exit(2);
}
const WITH_FILES = !process.argv.includes('--no-files');
const DEMO_PASSWORD = process.env.DEMO_PASSWORD ?? 'Pleng-Demo-2026!';
const DOMAIN = 'pleng-demo.test';
const ADMIN_EMAIL = process.env.ADMIN_EMAIL;
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD;
if (!ADMIN_EMAIL || !ADMIN_PASSWORD) {
  console.error('Set ADMIN_EMAIL and ADMIN_PASSWORD (the administrator you created).');
  process.exit(2);
}

/* ------------------------------ a small API client ------------------------------ */
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class Actor {
  constructor(label) {
    this.label = label;
    this.cookies = new Map();
  }
  async call(method, path, body, accept = [200, 201]) {
    const headers = { 'x-csrf-protection': '1', accept: 'application/json' };
    if (body !== undefined) headers['content-type'] = 'application/json';
    let response;
    for (let attempt = 0; ; attempt += 1) {
      if (this.cookies.size > 0) headers.cookie = [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; ');
      response = await fetch(`${API}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
      for (const line of response.headers.getSetCookie?.() ?? []) {
        const [pair] = line.split(';');
        const index = pair.indexOf('=');
        const name = pair.slice(0, index).trim();
        const value = pair.slice(index + 1).trim();
        if (value === '' || /expires=Thu, 01 Jan 1970/i.test(line)) this.cookies.delete(name);
        else this.cookies.set(name, value);
      }
      if (response.status === 429 && attempt < 6) {
        await sleep(2000 * (attempt + 1));
        continue;
      }
      break;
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

const day = (offset) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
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
const pdfBytes = () => Buffer.from('%PDF-1.1\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n');
const SOILS = [[181, 101, 59], [120, 144, 96], [150, 150, 160], [201, 170, 110], [90, 110, 140], [170, 90, 90]];
let photoCount = 0;
async function attach(actor, projectId, entityType, entityId, filename, mimeType, bytes) {
  const registered = await actor.call('POST', `/projects/${projectId}/attachments`, { entityType, entityId, filename, mimeType, sizeBytes: bytes.length, clientId: randomUUID() });
  if (registered.upload) {
    const put = await fetch(registered.upload.url, { method: registered.upload.method, headers: registered.upload.headers, body: bytes });
    if (!put.ok) throw new Error(`The file could not be stored (HTTP ${put.status}). Is the local file storage (s3rver) running?`);
  }
  await actor.call('POST', `/projects/${projectId}/attachments/${registered.attachment.id}/confirm`);
  photoCount += 1;
}
const photo = (actor, projectId, type, id, name) => attach(actor, projectId, type, id, `${name}.png`, 'image/png', pngBytes(320, 200, SOILS[photoCount % SOILS.length]));

/* ------------------------------------ the cast ----------------------------------- */
const slug = (name) => {
  const parts = name.toLowerCase().replace(/[^a-z ]/g, '').trim().split(/\s+/);
  return `${parts[0]}.${parts[parts.length - 1]}@${DOMAIN}`;
};
const ARCHITECTS = ['Wanjiru Kamau', 'Otieno Odhiambo', 'Achieng Onyango', 'Kiprop Chebet', 'Mwende Mutua'];
const ENGINEERS = [
  ['Kipchumba Rotich', 'Structural engineer'], ['Njoroge Mwangi', 'Structural engineer'], ['Fatuma Hassan', 'Civil engineer'],
  ['Barasa Wekesa', 'Mechanical engineer'], ['Naliaka Simiyu', 'Electrical engineer'], ['Mutheu Kioko', 'Quantity surveyor'],
];
const PMS = ['Grace Wambui Karanja', 'Peter Ouma Okello'];
const COWS = ['Samuel Kiptoo Langat', 'Mercy Nyambura Gathoni', 'Hassan Abdi Mohamed'];
const CLIENTS = [
  { name: "Tumaini Children's Trust", reps: ['Lucy Njeri Mbugua', 'Daniel Mutiso Mwanzia'] },
  { name: 'Harambee Schools Foundation', reps: ['Rebecca Atieno Owino', 'Michael Gitonga Murithi'] },
  { name: 'Msingi Education Fund', reps: ['Nelson Kiarie Wanjohi'] },
  { name: 'Afya Bora Health Foundation', reps: ['Halima Ali Abdullahi', 'Bernard Kipkorir Tanui'] },
  { name: "Upendo Mothers' Trust", reps: ['Priscilla Moraa Nyakundi'] },
  { name: 'Maji Safi Community Foundation', reps: ['Titus Mulwa Musyoka'] },
];
const CONTRACTORS = [
  { name: 'Savannah Builders Ltd', reps: ['Joseph Maina Ngugi', 'Esther Wairimu Kariuki'] },
  { name: 'Mwangaza Contractors Ltd', reps: ['David Kimani Gitau'] },
  { name: 'Rift Valley Construction Co.', reps: ['Josephat Kirui Sang', 'Cheruiyot Bett'] },
  { name: 'Lakeside Civil Works Ltd', reps: ['Collins Owino Ogola'] },
  { name: 'Nyika Builders Ltd', reps: ['Mohamed Bakari Said'] },
  { name: 'Coastline Contractors Ltd', reps: ['Zainab Mwanaisha Juma'] },
  { name: 'Highland Engineering Works Ltd', reps: ['Simon Wafula Namachanja'] },
];
// [name, place, client, contractor, stage]   stage 0 = just started ... 6 = work done and verified, inspections closed
const PROJECTS = [
  ["Tumaini Girls' Dormitory Block", 'Narok Town, Narok County', 0, 0, 6],
  ['Harambee Primary School Classroom Block (8 classrooms)', 'Mumias, Kakamega County', 1, 1, 5],
  ['Afya Bora Maternity Wing, Kisii Level 4 Hospital', 'Kisii Town, Kisii County', 3, 2, 4],
  ['Msingi Library and ICT Laboratory', 'Nyeri Town, Nyeri County', 2, 3, 3],
  ['Maji Safi Borehole and 100,000 Litre Water Tank', 'Mwingi, Kitui County', 5, 4, 2],
  ["Upendo Mothers' Shelter and Clinic", 'Kilifi Town, Kilifi County', 4, 5, 1],
  ['Turkana Dispensary and Staff Housing', 'Lodwar, Turkana County', 3, 6, 0],
  ['Harambee Secondary School Science Block', 'Machakos Town, Machakos County', 1, 0, 3],
  ["Tumaini Children's Home Dining Hall", 'Thika, Kiambu County', 0, 1, 2],
  ["Msingi Teachers' Houses (6 units)", 'Kitale, Trans Nzoia County', 2, 2, 4],
  ['Afya Bora Outpatient Block', 'Homa Bay Town, Homa Bay County', 3, 3, 5],
  ['Maji Safi Water Kiosk and Sanitation Block', 'Garissa Town, Garissa County', 5, 4, 1],
  ["Upendo Maternity Waiting Home", 'Kitengela, Kajiado County', 4, 5, 0],
  ['Harambee Special Needs Unit', 'Eldoret, Uasin Gishu County', 1, 6, 2],
  ['Tumaini Vocational Training Workshop', 'Nakuru Town, Nakuru County', 0, 0, 3],
  ["Msingi Girls' Secondary Administration Block", 'Meru Town, Meru County', 2, 1, 6],
  ['Afya Bora Laboratory and Pharmacy Block', 'Bungoma Town, Bungoma County', 3, 2, 4],
  ['Maji Safi School Sanitation (20 VIP latrines)', 'Kabarnet, Baringo County', 5, 3, 1],
  ['Upendo Day Care Centre', 'Likoni, Mombasa County', 4, 5, 2],
  // This one is started by a consultant, who becomes its project manager automatically (falls back to the administrator if refused).
  ['Harambee Primary School Feeding Kitchen and Store', 'Isiolo Town, Isiolo County', 1, 4, 0],
];
const PLACES = ['Block A, ground floor', 'Block B, first floor', 'Foundation line C', 'Roof level', 'Soak pit and septic tank', 'Perimeter wall'];
const SCENARIOS = [
  { obs: 'Honeycombing visible at the base of a column', title: 'Break out and repair the honeycombed concrete', body: 'Break out the defective concrete to sound material, clean, and repair with non-shrink structural grout. Submit photographs before and after.', type: 'defect_rectification' },
  { obs: 'Blockwork is out of plumb and mortar joints are uneven', title: 'Take down and rebuild the out-of-plumb blockwork', body: 'Take down the affected panel and rebuild to line and level with 10 mm joints. Inform the clerk of works before closing up.', type: 'defect_rectification' },
  { obs: 'Reinforcement cover looks below specification at the slab edge', title: 'Reposition spacers and re-inspect the reinforcement before the pour', body: 'Fix concrete spacers at 1 m centres to give 25 mm cover. Request inspection before any concrete is placed.', type: 'quality_testing' },
  { obs: 'Roofing timber is stored on bare ground and is getting wet', title: 'Store the roofing timber off the ground and under cover', body: 'Stack on bearers at least 150 mm above the ground, under a waterproof cover, with air gaps between layers.', type: 'quality_testing' },
  { obs: 'The approved drawing shows a 200 mm slab but 150 mm has been cast on the east bay', title: 'Revise the east bay to the approved slab thickness', body: 'Revised detail applies. Submit a method statement for the correction and a revised quantity.', type: 'design_change' },
];

/* -------------------------------------- run -------------------------------------- */
const warnings = [];
const failures = [];
const say = (text) => console.log(text);
const admin = new Actor('administrator');
await admin.login(ADMIN_EMAIL, ADMIN_PASSWORD);

say(`Populating ${API} ${WITH_FILES ? '(with photos and documents)' : '(no files)'}\n`);
const existingUsers = await admin.call('GET', '/users?limit=200');
if (existingUsers.some((u) => !/^(admin|mainconsultant)@/.test(u.email) && u.email.endsWith(`@${DOMAIN}`))) {
  console.error('Demo people already exist. Wipe first: node --env-file=.env scripts/local-wipe.mjs --yes');
  process.exit(1);
}
const organisations = await admin.call('GET', '/organisations?limit=200');
const pleng = organisations.find((o) => o.type === 'pleng');
if (!pleng) {
  console.error('No PLENG organisation. Create the administrator first (it creates PLENG).');
  process.exit(1);
}
let disciplines = [];
try {
  const found = await admin.call('GET', '/disciplines');
  if (Array.isArray(found)) disciplines = found;
} catch {
  warnings.push('Could not read the discipline list; every observation uses civil_structural.');
}
const disc = (re) => disciplines.find((d) => re.test(`${d.key} ${d.name ?? ''}`))?.key ?? 'civil_structural';
const D = { structural: disc(/struct|civil/i), architecture: disc(/archit/i) };

const used = new Set();
async function person(name, organisationId, extra = {}) {
  const email = slug(name);
  if (used.has(email)) throw new Error(`Two people would share ${email}`);
  used.add(email);
  const invited = await admin.call('POST', '/users', { organisationId, email, fullName: name });
  await new Actor(name).call('POST', '/auth/accept-invite', { token: invited.invite.token, password: DEMO_PASSWORD });
  return { name, email, id: invited.user.id, actor: null, ...extra };
}
const login = async (p) => (p.actor ??= await new Actor(p.name).login(p.email, DEMO_PASSWORD));

say('Organisations ...');
const clientOrgs = [];
for (const c of CLIENTS) clientOrgs.push(await admin.call('POST', '/organisations', { name: c.name, type: 'client' }));
const contractorOrgs = [];
for (const c of CONTRACTORS) contractorOrgs.push(await admin.call('POST', '/organisations', { name: c.name, type: 'contractor' }));

say('People ...');
const architects = [];
for (const n of ARCHITECTS) architects.push(await person(n, pleng.id, { title: 'Architect' }));
const engineers = [];
for (const [n, t] of ENGINEERS) engineers.push(await person(n, pleng.id, { title: t }));
const pms = [];
for (const n of PMS) pms.push(await person(n, pleng.id, { title: 'Project manager' }));
const cows = [];
for (const n of COWS) cows.push(await person(n, pleng.id, { title: 'Clerk of works' }));
const clientReps = [];
for (const [i, c] of CLIENTS.entries()) clientReps.push(await Promise.all(c.reps.map((n) => person(n, clientOrgs[i].id, { title: `Client, ${c.name}` }))));
const contractorReps = [];
for (const [i, c] of CONTRACTORS.entries()) contractorReps.push(await Promise.all(c.reps.map((n) => person(n, contractorOrgs[i].id, { title: `Contractor, ${c.name}` }))));
say(`  ${used.size} people created`);


async function story(project, ctx, stage, index) {
  const { P, pm, cow, arch, eng, contractor, contractorOrgId } = ctx;
  const a = await login(arch), e = await login(eng), c = await login(cow), m = await login(pm), k = await login(contractor);
  const place = (n) => PLACES[(index + n) % PLACES.length];
  const sc = SCENARIOS[index % SCENARIOS.length];
  const attendees = [pm.id, arch.id, eng.id, cow.id];

  if (stage >= 1) {
    const opened = await c.call('POST', `${P}/site-visits`, { visitType: 'stage_inspection', purpose: 'Stage inspection before the next pour', locationText: place(0), constructionStage: 'Substructure' });
    await c.call('POST', `${P}/sim/${opened.id}/entries`, { observations: [{ description: 'Excavations are to the approved depth and the blinding is in place. Reinforcement inspection held; the pour is planned for next week.', locationText: place(0) }] });
    await a.call('POST', `${P}/sim/${opened.id}/entries`, { observations: [{ description: 'Setting out agrees with the approved architectural drawings. Datum pegs are protected.', locationText: place(1), disciplineKey: D.architecture }] });
    if (WITH_FILES) {
      const page = await c.call('GET', `${P}/sim/${opened.id}`);
      for (const o of (page.entries?.observations ?? []).slice(0, 2)) await photo(c, project.id, 'observation', o.id, 'site-photo');
    }
    await m.call('POST', `${P}/site-visits/${opened.id}/close`, { attendedUserIds: attendees });
  }
  if (stage < 2) return;

  const visit = await e.call('POST', `${P}/site-visits`, { visitType: 'routine', purpose: 'Routine inspection of the works in progress', locationText: place(2), constructionStage: 'Superstructure' });
  await e.call('POST', `${P}/sim/${visit.id}/entries`, {
    observations: [
      { ref: 'o1', description: `${sc.obs}.`, locationText: place(2), disciplineKey: D.structural },
      { description: 'Site is generally tidy; materials are stored in the yard. Site meeting notes were not on display.', locationText: place(3) },
    ],
    instructions: [
      { title: sc.title, body: sc.body, instructionType: sc.type, dueDate: day(7), disciplineKey: D.structural, observationRef: 'o1', assignedProjectOrganisationId: contractorOrgId, issueNow: true },
      { title: 'Provide edge protection and signage on all open edges', body: 'Edge protection to the full perimeter of the upper floor before any further work, with safety signage at the entrances.', instructionType: 'hse_compliance', dueDate: day(2), assignedProjectOrganisationId: contractorOrgId, issueNow: true },
      { title: 'Submit the cube test results for the last three pours', body: 'Submit the 7-day and 28-day cube results for the three most recent pours, signed by the laboratory.', instructionType: 'quality_testing', dueDate: day(10), assignedProjectOrganisationId: contractorOrgId, issueNow: true },
      { title: 'Draft: confirm the curing regime for the next slab', body: 'Still being written. Not yet issued.', instructionType: 'quality_testing', dueDate: day(12), issueNow: false },
    ],
  });
  if (WITH_FILES) {
    const page = await e.call('GET', `${P}/sim/${visit.id}`);
    const first = page.entries?.observations?.[0];
    if (first) await photo(e, project.id, 'observation', first.id, 'defect-photo');
  }
  const list = async () => e.call('GET', `${P}/instructions?limit=50`);
  const find = async (start) => (await list()).find((i) => i.title.startsWith(start));
  const repair = await find(sc.title.slice(0, 20));
  const hse = await find('Provide edge protection');
  const tr = (who, id, to, comment) => who.call('POST', `${P}/instructions/${id}/transitions`, comment ? { to, comment } : { to });

  if (stage >= 3) {
    await tr(k, repair.id, 'acknowledged');
    await k.call('POST', `${P}/instructions/${repair.id}/responses`, { kind: 'clarification_request', body: 'Please confirm the grade of material required for the repair.' });
    await e.call('POST', `${P}/instructions/${repair.id}/responses`, { kind: 'clarification_reply', body: 'Minimum C25/30 equivalent or non-shrink structural grout, cured for 7 days.' });
    await tr(k, repair.id, 'in_progress');
    await tr(k, hse.id, 'acknowledged');
    await tr(k, hse.id, 'in_progress');
  }
  if (stage === 4) {
    await tr(k, hse.id, 'submitted_for_verification', 'Edge protection and signage installed on all open edges.');
    if (index % 2 === 0) {
      try {
        await tr(c, hse.id, 'in_progress', 'Toe boards are missing on the north edge. Please complete and resubmit.');
        await tr(k, hse.id, 'submitted_for_verification', 'Toe boards fitted on the north edge.');
      } catch (error) {
        warnings.push(`Send-back not tried on ${project.reference}: ${error.message.slice(0, 160)}`);
      }
    }
  }
  if (stage >= 5) {
    await tr(k, hse.id, 'submitted_for_verification', 'Edge protection and signage installed on all open edges.');
    if (WITH_FILES) {
      await photo(c, project.id, 'instruction', hse.id, 'edge-protection-checked');
      await tr(c, hse.id, 'site_verified', 'Checked on site: continuous, secured and toe-boarded on all open edges.');
    }
    await tr(k, repair.id, 'submitted_for_verification', 'Repair completed and cured. Photographs attached.');
  }
  if (stage === 6 && WITH_FILES) {
    await tr(m, hse.id, 'completed', 'Accepted.');
    await photo(c, project.id, 'instruction', repair.id, 'repair-checked');
    await tr(c, repair.id, 'site_verified', 'Repair inspected on site and found satisfactory.');
    await tr(m, repair.id, 'completed', 'Accepted. Closing.');
    await m.call('POST', `${P}/site-visits/${visit.id}/close`, { attendedUserIds: attendees });
  }
  if (WITH_FILES && stage >= 2 && index % 2 === 0) {
    const created = await a.call('POST', `${P}/documents`, { category: 'specification', title: 'Concrete and masonry works specification', revisionLabel: 'A', disciplineKey: D.structural });
    const revision = created.revisions[0];
    await attach(a, project.id, 'document_revision', revision.id, 'works-specification.pdf', 'application/pdf', pdfBytes());
    await a.call('POST', `${P}/documents/${created.id}/revisions/${revision.id}/decision`, { decision: 'approve', comment: 'Checked against the approved drawings.' });
  }
}

say('Projects ...');
const summary = [];
for (const [index, [name, place, clientIdx, contractorIdx, stage]] of PROJECTS.entries()) {
  const pm = pms[index % 2], cow = cows[index % 3], arch = architects[index % 5], eng = engineers[index % 5]; // engineers 0-4; the quantity surveyor joins every third project
  const contractor = contractorReps[contractorIdx][0];
  process.stdout.write(`  ${String(index + 1).padStart(2)}. ${name} [stage ${stage}] ... `);
  try {
    let project;
    let creatorIsPm = false;
    const body = { name, locationText: place, lifecyclePhase: 'implementation', description: `${name}, funded by ${CLIENTS[clientIdx].name}. Demonstration data.` };
    if (index === PROJECTS.length - 1) {
      try {
        const starter = await login(architects[0]);
        project = await starter.call('POST', '/projects', body);
        creatorIsPm = true;
      } catch (error) {
        warnings.push(`A consultant could not start a project, so the administrator did: ${error.message.slice(0, 160)}`);
      }
    }
    project ??= await admin.call('POST', '/projects', body);
    const po = {
      consultant: await admin.call('POST', `/projects/${project.id}/organisations`, { organisationId: pleng.id, projectRole: 'consultant' }),
      contractor: await admin.call('POST', `/projects/${project.id}/organisations`, { organisationId: contractorOrgs[contractorIdx].id, projectRole: 'contractor' }),
      client: await admin.call('POST', `/projects/${project.id}/organisations`, { organisationId: clientOrgs[clientIdx].id, projectRole: 'client' }),
    };
    const add = (p, roleKey, team) => admin.call('POST', `/projects/${project.id}/members`, { userId: p.id, roleKey, projectOrganisationId: po[team].id });
    const starterId = creatorIsPm ? architects[0].id : null;
    if (starterId) {
      // The consultant who started the project is its project manager already; the other PM is not needed.
    } else {
      await add(pm, 'project_manager', 'consultant');
    }
    const team = [[arch, 'consultant'], [eng, 'consultant']];
    if (index % 3 === 0) team.push([engineers[5], 'consultant']);
    if (index % 4 === 1) team.push([engineers[(index + 2) % 5], 'consultant']);
    for (const [p, roleKey] of team) if (p.id !== starterId) await add(p, roleKey, 'consultant');
    await add(cow, 'clerk_of_works', 'client');
    for (const r of contractorReps[contractorIdx]) await add(r, 'contractor_representative', 'contractor');
    for (const r of clientReps[clientIdx]) await add(r, 'client_representative', 'client');
    const projectManager = creatorIsPm ? architects[0] : pm;
    if (stage > 0) {
      await story(project, { P: `/projects/${project.id}`, pm: projectManager, cow, arch, eng, contractor, contractorOrgId: po.contractor.id }, stage, index);
    }
    summary.push([project.reference, name, projectManager.name, stage]);
    console.log(`ok ${project.reference}${creatorIsPm ? ' (started by a consultant, who became its PM)' : ''}`);
  } catch (error) {
    failures.push(`${name}: ${error.message}`);
    console.log('FAILED');
  }
}

/* ----------------------------------- the report ---------------------------------- */
const STAGE = ['just started', 'one closed inspection', 'open inspection, instructions issued', 'instructions acknowledged and under way', 'work submitted, waiting for the clerk of works', 'verified on site, waiting for the project manager', 'finished and closed'];
console.log(`\n${'='.repeat(86)}\nDEMO DATA READY.  Shared password for every person below: ${DEMO_PASSWORD}\n${'='.repeat(86)}`);
console.log('\nProjects');
for (const [ref, name, pmName, stage] of summary) console.log(`  ${ref}  ${name}  (PM ${pmName}; ${STAGE[stage]})`);
const block = (title, people) => {
  console.log(`\n${title}`);
  for (const p of people) console.log(`  ${p.name.padEnd(26)} ${p.email}`);
};
block('Project managers', pms);
block('Clerks of works', cows);
block('Architects', architects);
block('Engineers and quantity surveyor', engineers);
block('Contractor representatives', contractorReps.flat());
block('Client representatives', clientReps.flat());
console.log('\nA main consultant (sees every project) is the one you created with --system-role main_consultant.');
console.log(`${photoCount} photos stored.`);
if (warnings.length > 0) console.log(`\nNotes:\n${[...new Set(warnings)].map((w) => `  - ${w}`).join('\n')}`);
if (failures.length > 0) {
  console.log(`\n${failures.length} project(s) did not finish:\n${failures.map((f) => `  - ${f}`).join('\n')}`);
  process.exit(1);
}
