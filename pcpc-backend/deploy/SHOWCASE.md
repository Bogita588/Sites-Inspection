# Showcase: preparation, dry run and demo

Everything here is for the app at https://sites-inspection.pleng.net with the API at https://pcpc-api.pleng.net.
Commands marked `server$` run on the VPS (as `ngangadev`, in `~/app/pcpc-backend/deploy`). Type them rather than pasting
if you can: pasted text sometimes carries an invisible character that makes a command fail.

## The order, and when each step is "done"

| # | Step | Time | Done when |
|---|---|---|---|
| 1 | File storage on Contabo | 30 min | the self-test ends with "All storage checks passed" |
| 2 | Nightly backup | 20 min | a manual backup prints "backup ok" and the schedule is listed |
| 3 | Showcase accounts and demo project | 15 min | the script prints six sign-ins and "SHOWCASE READY" |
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
`PRJ-SHOW-001`, one account per role with a generated password, and a small story. It prints the six sign-ins **once**:
copy them straight into a password manager. It does nothing if the project or any of the six addresses already exists.

The accounts are made from your own address with a tag (`you+pm@gmail.com`). The app sends no email, so these all arrive
in your inbox, and nothing needs to be sent.

### What each account sees (checked against the real backend)

Visibility is an **audience**, not a level: `internal` is PLENG only, `contractor` is PLENG and the contractor, `client`
is PLENG and the client. **A record shared with the client is not shown to the contractor**, and the reverse.

| Account | Sees |
|---|---|
| Project manager, consultant, main consultant engineer, clerk of works | Everything: 3 observations, 1 instruction, 3 defects, 2 documents, 2 site visits |
| Contractor representative | Only what is shared with the contractor: 1 observation, the instruction, 3 defects, the specification |
| Client representative | Only what is shared with the client: 1 progress note and 1 progress summary document |
| Administrator (you) | Administration, projects and the team; no work screens, by design |

If the script stops partway, read its message. To make a second, separate set (for example the evening before):
`SHOWCASE_REFERENCE=PRJ-SHOW-002 SHOWCASE_TAG=2 ./showcase.sh`.

## 4. Dry run on a real phone and tablet

Use **mobile data**, not the office Wi-Fi. Use two devices: a phone, and a tablet (try both portrait and landscape).
Do this on `PRJ-SHOW-001`. Write down anything odd with a screenshot, the device and what you tapped.

| Check | Expected | OK |
|---|---|---|
| Sign in as each of the six accounts on the phone | All six reach the projects page; the client sees little | |
| Consultant: open defect DEF-0001 | Its photo shows | |
| Consultant: record an observation with **Take photo** | The camera opens; the photo uploads and shows | |
| Clerk of works: request a site visit | It appears as Requested | |
| Project manager (tablet): open the visit, choosing who may write on its SIM page | It becomes Open and its SIM page can be written on | |
| Consultant: write the SIM page (an observation, a defect, an instruction, with photos), then complete the visit | The entries appear on the page; after completing, the page is locked | |
| Contractor: open the instruction, acknowledge, ask a question | The thread shows it; the consultant can reply | |
| Contractor: start work on a defect and submit proof with a photo | Sent for verification; the consultant sees the photo | |
| Consultant: verify and close it | Closed; the history lists every step with names | |
| Documents: upload a PDF, approve it, download it on the phone | In force; the file downloads | |
| Documents: try a CAD (.dwg) file | A clear message to export it to PDF | |
| Client: open the work screens | Only the two shared items | |
| Administrator (tablet): invite a person, open the link on another device | They set a password and sign in | |
| Change a password | You are taken to sign-in with a notice; the new password works | |
| Leave the phone idle for 20 minutes, then tap | Still signed in (or a clean redirect to sign-in) | |
| Layout | Nothing cut off or overlapping; the bottom tab bar on the phone; the side rail on the tablet | |
| Speed on mobile data | Note the seconds for the first page. Over 8 seconds is worth telling me | |

## 5. The evening before

1. `server$ docker compose ps` shows `db` and `api` healthy, and `curl -i https://pcpc-api.pleng.net/api/v1/health` gives 200.
2. `server$ df -h /` has room; `tail ~/pcpc-backup.log` shows last night's "backup ok".
3. The dry run changed `PRJ-SHOW-001`. For a clean start, set up a fresh set:
   `SHOWCASE_REFERENCE=PRJ-SHOW-002 SHOWCASE_TAG=2 ./showcase.sh`, and use that one for the meeting.
4. Passwords are in a password manager and on your phone. Keep a **backup plan**: a short screen recording of the demo,
   in case the connection fails. Bring a hotspot.
5. Make no changes to the server or the app in the last 24 hours.

## 6. Demo script (about 15 minutes)

| Who, on what | Do | Say |
|---|---|---|
| Administrator, laptop | Show Administration: people, organisations, the project's team | "This is how a project is set up. People get a link; no shared passwords." |
| Clerk of works, phone | Request a site visit | "Site staff request visits from the field." |
| Project manager, tablet | Open the visit and choose who may write on its SIM page | "The PM opens a visit and decides who writes on it. Every decision is recorded." |
| Consultant, phone | Open the visit's SIM page and write one entry: an observation with a photo, a defect raised from it, an instruction. Save | "One form, three kinds of record, saved together or not at all." |
| Contractor, phone | See the assigned defect, start work, submit proof | "Evidence is not verification." |
| Consultant | Verify and close; open the history | "Closed only through verification. Everything is traceable." |
| Consultant, then contractor | Issue an instruction; the contractor acknowledges and asks a question | "An instruction never changes the contract sum by itself." |
| Consultant | Upload a document, approve it, download it | "Only the approved revision is in force." |
| Client, phone | Show the two shared items only | "The client sees only what is shared with them." |

Be upfront about these: the approval rules are **proposals, not approved PLENG policy**; there is no email yet (links are sent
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
