# Showcase: preparation, dry run and demo

Everything here is for the app at https://sites-inspection.pleng.net with the API at https://pcpc-api.pleng.net.
Commands marked `server$` run on the VPS (as `ngangadev`, in `~/app/pcpc-backend/deploy`). Type them rather than pasting
if you can: pasted text sometimes carries an invisible character that makes a command fail.

## The order, and when each step is "done"

| # | Step | Time | Done when |
|---|---|---|---|
| 1 | File storage on Contabo | 30 min | the self-test ends with "All storage checks passed" |
| 2 | Nightly backup | 20 min | a manual backup prints "backup ok" and the schedule is listed |
| 3 | Showcase accounts and demo project | 15 min | the script prints five sign-ins and "SHOWCASE READY" |
| 4 | Dry run on a real phone and tablet | 45 min | every row of the checklist below is ticked |
| 5 | The evening before | 15 min | a fresh showcase is set up and the checks pass |
| 6 | The showcase | 15 min | you follow the demo script |
| 7 | Afterwards: the partner conversation and clean-up | 30 min | decisions written down |

## 1. File storage

You need a **private** bucket and its keys from the Contabo panel (Account, Security & Access, S3 Object Storage
Credentials). Never paste the keys anywhere except the server's `.env`.

```bash
server$ nano .env      # S3_ENDPOINT, S3_REGION, S3_BUCKET, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY
server$ docker compose up -d --force-recreate api
server$ docker compose run --rm tools node scripts/storage-cors.mjs
server$ docker compose run --rm tools node scripts/storage-selftest.mjs
```

| Self-test says | Meaning and fix |
|---|---|
| "the keys are valid and the bucket exists" FAILS | Wrong endpoint, region, bucket name or keys. The endpoint is the bucket URL without the bucket name |
| "NOT readable without a signed link" FAILS | The bucket is public. Make it private in the Contabo panel |
| a CORS line FAILS | Run `storage-cors.mjs` again. If it says the provider does not support the call, stop and tell me |
| "upload links carry no checksum parameters" FAILS | Tell me. The image may be out of date: `docker compose build api` |

## 2. Nightly backup

```bash
server$ ./backup.sh                       # expect: "uploaded db-backups/..." then "backup ok"
server$ chmod 700 ~/pcpc-backups          # backups hold personal data and password hashes
server$ crontab -e                        # add this line (03:00 server time, daily)
0 3 * * * /home/ngangadev/app/pcpc-backend/deploy/backup.sh >> /home/ngangadev/pcpc-backup.log 2>&1
server$ crontab -l                        # the line must be listed
```

Practise **one restore** on a scratch database so you know it works (the commands are in DEPLOYMENT.md, Part 8).
Tomorrow morning check `tail ~/pcpc-backup.log` for "backup ok". Make a manual backup again right after step 3, so you
have a restore point of the clean demo.

## 3. Showcase accounts and a demo project

On your laptop, in `pcpc-backend` (note the `&&`: a failing check stops everything):

```bash
pnpm verify && git add scripts/showcase-setup.mjs deploy/showcase.sh deploy/SHOWCASE.md \
  && git update-index --chmod=+x deploy/showcase.sh \
  && git commit -m "feat(deploy): showcase set-up script and plan" && git push
```

On the server:

```bash
server$ cd ~/app && git pull && cd pcpc-backend/deploy
server$ docker compose build api            # the script lives inside the image
server$ ./showcase.sh                       # asks for your admin login, your email, and whether to add sample files
```

Answer **y** to sample files only after step 1 passes. The script creates two organisations, the project
a project called "Showcase Office Block" (its reference, such as PRJ-0001, is generated), five accounts (project manager, consultant, clerk of works, contractor, client) with generated passwords, and a
small story. It prints the five sign-ins **once**: copy them straight into a password manager. It does nothing if the project or
any of the five addresses already exists.

**The Project Lead** (the main consultant role) is a system-wide role with no project, so the script does not create one. If you want one in the demo:
`./create-admin.sh main_consultant` or, in the app, Administration, Users, Invite person with Platform access set to Project Lead (the script asks for an email, a name and a password). They then see every project, including the
showcase, without being added to it.

The accounts are made from your own address with a tag (`you+pm@gmail.com`). The app sends no email, so these all arrive
in your inbox, and nothing needs to be sent.

### What each account sees (checked against the real backend)

Everything written on the Site Instruction Manual is **shared with all parties by default**. `internal` keeps a record to PLENG, and a draft
instruction (not yet issued) is also PLENG's alone. The client and the clerk of works are on the client's side. (The clerk of works works for PLENG, and is placed under the client's organisation on the project.)

| Account | Sees |
|---|---|
| Project manager, consultant | Everything: 2 inspections, 4 observations (one internal), 4 instructions (one a draft), 2 documents |
| Clerk of works, client representative | Everything shared with all parties: 2 inspections, 3 observations, 3 instructions, the client summary document |
| Contractor representative | 2 inspections, 3 observations, 3 instructions, the concrete specification |
| Project Lead (if you add one) | Everything, on every project |
| Administrator (you) | Administration, projects and the team; no work screens, by design |

The story: one **closed** inspection (with who was present recorded), one **open** one; observations from the clerk of works, the
contractor and the consultant, each labelled with where it came from; four instructions of different types (a defect
rectification, a design change flagged for the BOQ, an HSE compliance, a draft); the HSE instruction already **finished, verified
on site by the clerk of works with a photo, and closed by the project manager** (with sample files).

If the script stops partway, read its message. To make a second, separate set (for example the evening before):
`SHOWCASE_PROJECT_NAME="Showcase Office Block 2" SHOWCASE_TAG=2 ./showcase.sh`.

## 4. Dry run on a real phone and tablet

Use **mobile data**, not the office Wi-Fi. Use two devices: a phone, and a tablet (try both portrait and landscape).
Do this on the showcase project. Write down anything odd with a screenshot, the device and what you tapped.

| Check | Expected | OK |
|---|---|---|
| Sign in as each of the five accounts on the phone | All five reach the projects page | |
| Any person: sign in and look at the first page | Project cards, your schedule (today's inspection flagged), and what is waiting on you. The dark mode button is there but does nothing yet | |
| Consultant: **New site inspection** from the first page, scheduled for today | It opens its Site Instruction Manual page at once; back on the first page it is flagged TODAY | |
| Consultant: open the open inspection's page (Site inspection > Site Instruction Manual) | Observations and instructions show, each observation with a "From:" label | |
| Consultant or clerk of works: on the sheet, **Add observation**, write what you saw, add a photo | The same dialog as on the Observations page, with the inspection already chosen. It appears with its photo below it | |
| Same person: **Edit** the observation | It is marked **Edited** | |
| Same person: **Add instruction**, once issued and once as a draft; **Edit** the draft | A draft is edited with no reason; an issued one needs a reason and is marked **Edited ×1** | |
| Consultant: open the photo of an observation | It opens full size; the arrow keys and Escape work | |
| Consultant: at the bottom, **Take photo** of a page of the paper manual; open "Who signed it?" and fill it in; **File** | The page is numbered, shows who signed it, and opens full size | |
| Anyone: open the Site Instruction Manual list | Each inspection shows a cover photo and its page count | |
| Consultant: record an observation with **Take photo** | The camera opens; the photo uploads and shows | |
| Contractor: open a **New inspection** (try Emergency) | It opens at once. Nothing to request, nobody to approve | |
| Contractor: add an observation to it | It shows "From: Contractor". The form offers no instruction | |
| Clerk of works: add an observation to the same page | It shows "From: Clerk of works" | |
| Project manager (tablet): **Close inspection**, tick who was present | The page locks, and shows who was present | |
| Consultant: write an instruction, choosing a **type** and a **deadline** | Both are required; a design change starts flagged for the BOQ | |
| Contractor: under **Progress > Instructions**, open the instruction, acknowledge, ask a question | The thread shows it; the consultant can reply | |
| Contractor: under Progress, start work, then **submit it as finished** | It waits for the clerk of works | |
| Clerk of works: under Progress, attach a photo, then **Verify on site** with what was checked | It shows "Verified on site"; the contractor sees who and when | |
| Project manager: under Progress, **Verify and close** | Closed; the history lists every step with names | |
| Project manager: on another finished instruction, close it without the clerk of works | The app asks why; it will not close without a reason | |
| Documents: upload a PDF, approve it, download it on the phone | In force; the file downloads | |
| Documents: try a CAD (.dwg) file | A clear message to export it to PDF | |
| Client: open the Site Instruction Manual, open a New inspection and record an observation | Everything shared is readable. The client can add observations, but is offered no way to write instructions or close | |
| Administrator (tablet): invite a person; open **Disciplines** and add one | The invitation link works; the new discipline is offered on forms | |
| Change a password | You are taken to sign-in with a notice; the new password works | |
| Leave the phone idle for 20 minutes, then tap | Still signed in (or a clean redirect to sign-in) | |
| Layout | Nothing cut off or overlapping; the bottom tab bar on the phone; the side rail on the tablet | |
| Speed on mobile data | Note the seconds for the first page. Over 8 seconds is worth telling me | |

## 5. The evening before

1. `server$ docker compose ps` shows `db` and `api` healthy, and `curl -i https://pcpc-api.pleng.net/api/v1/health` gives 200.
2. `server$ df -h /` has room; `tail ~/pcpc-backup.log` shows last night's "backup ok".
3. The dry run changed the showcase project. For a clean start, set up a fresh set:
   `SHOWCASE_PROJECT_NAME="Showcase Office Block 2" SHOWCASE_TAG=2 ./showcase.sh`, and use that one for the meeting.
4. Passwords are in a password manager and on your phone. Keep a **backup plan**: a short screen recording of the demo,
   in case the connection fails. Bring a hotspot.
5. Make no changes to the server or the app in the last 24 hours.

## 6. Demo script (about 15 minutes)

| Who, on what | Do | Say |
|---|---|---|
| Administrator, laptop | Show Administration: people, organisations, disciplines, the project's team | "This is how a project is set up. People get a link; no shared passwords." |
| Contractor, phone | Open a New inspection and log an observation with a photo | "Anyone on site can open an inspection and record what they see. There is nothing to approve." |
| Clerk of works, phone | Add an observation to the same page | "Every note says where it came from. The system sets that, so it cannot be faked." |
| Consultant, phone | Add an observation and an instruction together (choose its type and deadline) | "An observation records fact. An instruction is an order, and it has a type and a deadline." |
| Contractor, phone | Acknowledge, start work, submit it as finished | "Finished is not verified." |
| Clerk of works | Attach a photo and verify on site | "The client's eyes on site, with evidence." |
| Project manager, tablet | Verify and close; open the history | "Closed only through verification. Everything is traceable." |
| Project manager, tablet | Close the inspection, ticking who was present | "The page locks, and the record shows who was there." |
| Consultant | Upload a document, approve it, download it | "Only the approved revision is in force." |
| Client, phone | Open the Site Instruction Manual | "The client reads everything shared with them, and can record what they see. They never write instructions." |

Be upfront about these: the rules (who may issue, who verifies, who closes) are **decisions by the product owner, not yet confirmed by PLENG**; there is no email yet (links are sent
by hand); drawings must be PDF; offline mode, meetings and the commercial modules are later phases.

## 7. Afterwards

Disable the demo accounts (Administration, People, Disable), including the second set.

### Agenda for the conversation with your partner

1. **The firewall is off.** Turning it on (only SSH, 80, 443) made his apps stop, so it was switched off. Ports **3000, 4000,
   5432 and 5433** are open to the internet again. Which must be public? Close the rest by binding them to localhost.
   One probable cause: `pleng-dms` runs directly on the host (port 3001) and Traefik reaches it from inside Docker, which the
   firewall blocked. Enabling it again needs rules for that, with a 10-minute self-undo timer as a safety net.
2. **SSH.** Root login and password login are off; he has his own account. Two extra keys (`jenkins`, `ti-contabo-server`)
   sit on the `ngangadev` account. Where do they come from, and should automation get its own account instead?
3. **Reboots and updates.** Kernel updates need a reboot. Agree a maintenance window; a reboot restarts every app.
4. **Docker.** It was updated when PCPC was installed (now 29.9.3). Do his stacks still behave? Nobody should run `docker
   system prune` here.
5. **Backups.** PCPC backs up its own database nightly to `~/pcpc-backups` and to the bucket. His are separate
   (`/opt/pleng-backups`). Consider Contabo snapshots as a third layer.
6. **Resources.** PCPC's containers are capped at 1 GB of memory each on an 8 GB server. Anyone watching memory and disk?
7. **Secrets in plain files.** Files such as `fairshare_*` and `pleng_dms_*` sit in root's home. Consider a restricted
   secrets folder.

## If something goes wrong on the day

| Symptom | First thing to try |
|---|---|
| Sign-in says it cannot reach the server | `curl https://pcpc-api.pleng.net/api/v1/health` from your phone; on the server `docker compose ps` |
| "Too many requests" | `RATE_LIMIT_MAX` in `.env`, then `docker compose up -d --force-recreate api` |
| Photos or documents fail | Run the storage self-test (step 1) |
| Everything is slow | `docker stats --no-stream`; tell your partner if the other apps are busy |
| A page is blank | Reload; check the browser console and tell me what it says |

## Where things are now (Drop 4)

- **First page:** project cards (Show details adds location, status and your role), a schedule of your open inspections with today's flagged, and "Waiting on you".
- **Inside a project:** Overview, **Site inspection** (Site Instruction Manual, Observations, Instructions: where instructions are written and edited, everyone else only views them), **Progress** (Instructions: where they are acted on, plus field reports and time), Reports (coming), Docs, Team.
- The contractor and Clerk of works act on instructions under **Progress**, not under Site inspection.

## The paper manual (Drop 5)

At the bottom of each inspection's page. The consultants, the project manager and the Clerk of Works can photograph or upload pages while the inspection is open. Everyone on the project can open them. Pages are numbered in order, and who signed a page (name, organisation, role, date) is optional. Closing the inspection locks the manual.

## Who writes in the book (Drop 6)

Only the **consultants and the clerk of works** add and edit observations and instructions. The project manager, the Project Lead, the contractor and the client **read** them. The project manager still opens and closes inspections, files the pages of the paper manual, and verifies and closes the work. Everything in the book is read by every party; there is no audience to choose. There is nothing about the BOQ or a financial impact anywhere.
