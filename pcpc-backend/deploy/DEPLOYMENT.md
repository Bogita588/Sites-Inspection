# Deploying the PCPC backend

**Contabo VPS** (API + database) · **Contabo Object Storage** (files) · **Vercel** (the web app, already deployed)

```
Browser ──https──► Vercel (web app) ──/api/v1/*──► https://pcpc-api.pleng.net  (Caddy, HTTPS)
   │                                                      │
   │                                                      ▼
   └── photos & documents, direct ──► Contabo Object   API container ──► Postgres container
       (short-lived signed links)     Storage (private)  (same server, not reachable from outside)
```

Everything below runs from the `pcpc-backend` folder unless a step says otherwise. Steps marked **(you)** happen in a
web panel or on your laptop. Commands marked `server$` run on the VPS.

## Part 1 · Create the three things you need

1. **DNS records at pleng.net** (you). Two names, both on the domain you already own:
   * **`pcpc-api.pleng.net`** is the API. Add an **A record** named `pcpc-api` pointing to the VPS's IPv4 address
     (you get the address in step 2). Wait a few minutes, then check it with `nslookup pcpc-api.pleng.net`.
   * **`sites-inspection.pleng.net`** is the web app. In Vercel → your project → **Settings → Domains**, add it and
     create the DNS record Vercel tells you to (usually a CNAME). **Check the spelling now**: your Vercel project is
     `site-inspections-kappa`, so make sure `sites-inspection` is the name you really want people to type.
2. **A VPS** (you). Contabo, Ubuntu 24.04. Note its IPv4 address and the root login Contabo emails you.
3. **A bucket** (you). Contabo panel → Object Storage → create a **private** bucket called `pcpc-files`.
   Note: the **region** (for example `eu2`), the bucket's **URL without the bucket name** (this is `S3_ENDPOINT`, for
   example `https://eu2.contabostorage.com`) and the **keys** (Account → Security & Access → S3 Object Storage
   Credentials). Optionally create a second bucket `pcpc-backups` for off-server database copies.

## Part 2 · Prepare the server

Log in as root from your laptop: `ssh root@SERVER_IP`.

```bash
# update, then a normal user instead of root
apt update && apt -y upgrade
adduser deploy                    # choose a strong password
usermod -aG sudo deploy
```

From your **laptop**, give that user your SSH key (create one first with `ssh-keygen -t ed25519` if you have none):

```bash
cat ~/.ssh/id_ed25519.pub | ssh deploy@SERVER_IP "mkdir -p ~/.ssh && cat >> ~/.ssh/authorized_keys && chmod 700 ~/.ssh && chmod 600 ~/.ssh/authorized_keys"
```

**Open a second terminal and check `ssh deploy@SERVER_IP` works with the key.** Only then, on the server as root:

```bash
printf 'PasswordAuthentication no\nPermitRootLogin no\n' > /etc/ssh/sshd_config.d/99-pcpc.conf
systemctl restart ssh
ufw allow OpenSSH && ufw allow 80/tcp && ufw allow 443/tcp && ufw allow 443/udp && ufw --force enable
apt -y install unattended-upgrades
```

Install Docker, as the `deploy` user (log in again after this so the group applies):

```bash
server$ curl -fsSL https://get.docker.com | sudo sh
server$ sudo usermod -aG docker deploy
```

## Part 3 · Put the code on the server

Recommended: a read-only **deploy key**.

```bash
server$ ssh-keygen -t ed25519 -f ~/.ssh/pcpc_deploy -N ""
server$ cat ~/.ssh/pcpc_deploy.pub        # add this in GitHub: repository → Settings → Deploy keys (read-only)
server$ GIT_SSH_COMMAND='ssh -i ~/.ssh/pcpc_deploy' git clone -b ngangadev git@github.com:YOUR-USER/YOUR-REPO.git
server$ cd YOUR-REPO/pcpc-backend
server$ git config core.sshCommand 'ssh -i ~/.ssh/pcpc_deploy'
```

(Without GitHub: on your laptop `tar --exclude=node_modules --exclude=.git -czf pcpc-backend.tgz pcpc-backend`,
`scp pcpc-backend.tgz deploy@SERVER_IP:`, then unpack it on the server.)

In your repository, add `deploy/.env` to `.gitignore` so secrets are never committed.

## Part 4 · Configure

```bash
server$ cd deploy
server$ ./init-env.sh        # creates .env with every password and secret generated for you (they are not shown)
server$ nano .env            # fill in the two S3 keys; check S3_ENDPOINT and S3_REGION against your bucket
```

The database has three logins, as your `drizzle/sql/production-hardening.sql` requires: an administrator (set-up and
backups only), `pcpc_migrator` (creates tables) and `pcpc_app` (what the API runs as; it owns nothing, so it cannot drop
tables or the audit protection). `init-env.sh` makes all three passwords. The API refuses to start in production with a
missing or malformed setting, and prints exactly which one.

## Part 5 · First start

```bash
server$ docker compose build api            # compiles the code into the image; a few minutes the first time
server$ docker compose up -d db
server$ ./db-init.sh before                 # once: creates the two logins and locks the database down
server$ ./migrate.sh                        # creates the tables, as the migrator login
server$ ./db-init.sh after                  # grants permissions, then checks them: every line must say "ok"
server$ docker compose run --rm api pnpm db:seed          # roles, permissions and disciplines (safe to repeat)
```

If `db:seed` says "permission denied", stop and tell me. Do not work around it by giving the API login more rights.

Create the first administrator (a real account; choose a strong password):

```bash
server$ docker compose run --rm api pnpm user:create --email you@pleng.co.ke --name "Your Name" --org "PLENG" --org-type pleng --password 'a-long-password' --system-role ict_admin
```

Start everything and check it:

```bash
server$ docker compose up -d
server$ docker compose ps                                  # db, api and caddy should be "running" / "healthy"
server$ docker compose logs --tail 50 api
curl -i https://pcpc-api.pleng.net/api/v1/health           # from anywhere: expect 200
```

The demo seed (`demo:seed`) deliberately refuses to run in production. Real accounts are created in the app under
Administration, or with `user:create`.

## Part 6 · Storage: allow uploads, then prove it

```bash
server$ docker compose run --rm api node scripts/storage-cors.mjs      # allows your Vercel address to upload and download
server$ docker compose run --rm api node scripts/storage-selftest.mjs  # must end with "All storage checks passed."
```

The self-test uploads a file with a signed link, reads it back, checks that the bucket is private, and checks the
browser permission request (CORS). **Do not go further until it passes.** If `storage-cors.mjs` reports that the
provider does not support the call, stop and tell me: uploads can be routed through the API instead.

## Part 7 · Connect Vercel

1. Vercel → your project → **Settings → Environment Variables**: add `BACKEND_URL` = `https://pcpc-api.pleng.net`
   (Production, and Preview if you use it). No trailing slash.
   Use the same value whichever address you open the app from.
2. **Deployments → Redeploy.** The address is fixed when the app is built, so a redeploy is required after any change.
3. Open the app and sign in with the administrator from Part 5. **Sign-in belongs to one address**: someone signed in on
   `site-inspections-kappa.vercel.app` is not signed in on `sites-inspection.pleng.net`. Once your own domain works, give
   people only that one.
4. Check the cookies: in the browser, DevTools → Application → Cookies. Both `pcpc_at` and `pcpc_rt` should be
   `HttpOnly` and `Secure`.

## Part 8 · Backups (do this before anyone enters real data)

```bash
server$ ./backup.sh                                       # run once by hand; it prints "backup ok"
server$ crontab -e                                        # then add this line (03:00 server time, daily):
0 3 * * * /home/deploy/YOUR-REPO/pcpc-backend/deploy/backup.sh >> /home/deploy/pcpc-backup.log 2>&1
```

Each run keeps a local copy for 14 days and an off-server copy in the bucket (`db-backups/`) for 30 days. A failed or
cut-short dump is rejected and never kept.

**Practise a restore once**, on a scratch database, so you know it works:

```bash
server$ set -a; . ./.env; set +a
server$ docker compose exec -T db psql -U "$POSTGRES_USER" -d postgres -c "CREATE DATABASE restore_test"
server$ zcat ~/pcpc-backups/pcpc-LATEST.sql.gz | docker compose exec -T db psql -U "$POSTGRES_USER" -d restore_test -v ON_ERROR_STOP=1 -q
server$ docker compose exec -T db psql -U "$POSTGRES_USER" -d restore_test -c "select count(*) from users"
server$ docker compose exec -T db psql -U "$POSTGRES_USER" -d postgres -c "DROP DATABASE restore_test"
```

Also use Contabo's VPS snapshot feature occasionally: it is a separate safety net.
Files in the bucket are not backed up by these scripts. They are only as safe as the bucket.

## Part 9 · Updating later

```bash
server$ cd ~/YOUR-REPO/pcpc-backend && git pull
server$ cd deploy && ./backup.sh                                  # always back up before a migration
server$ docker compose build api
server$ ./migrate.sh && ./db-init.sh after                        # migrate, then re-check the permissions
server$ docker compose up -d
```

## Part 10 · If something goes wrong

| Symptom | Likely cause and what to do |
|---|---|
| Caddy cannot get a certificate | The DNS record does not point to this server yet, or port 80 is blocked. `docker compose logs caddy` |
| `502 Bad Gateway` | The API is not running. `docker compose logs api` (it prints which setting is invalid, if that is the problem) |
| API keeps restarting | Almost always a bad setting in `.env`. Read the first lines of `docker compose logs api` |
| Sign-in works on the server but not through Vercel | `BACKEND_URL` is wrong, or the app was not redeployed after you set it. Check `COOKIE_SECURE=true` |
| Signed out repeatedly, or "Too many requests" | The API sees all visitors as one address (the proxy chain). Tell me; this needs a code setting |
| Photo or document upload says "failed" | Bucket CORS. Run `scripts/storage-selftest.mjs` |
| `permission denied for table ...` in the API log | A new table has not been granted to the API login. Run `./db-init.sh after` |
| Disk filling up | `docker system df`; old local backups (`~/pcpc-backups`); image layers: `docker image prune` |

## Before the showcase

* Use **new, strong passwords** for every account. Passwords used while building must not be reused.
* Create your teammates' accounts under **Administration → People** and send each person their link yourself
  (the app does not send email yet).
* Use **made-up project data**. This is a showcase build: the approval rules are provisional proposals,
  not approved PLENG policy, and say so in the meeting.
* Do a full dry run from a phone on mobile data, not only your office Wi-Fi.
* Remember **drawings must be uploaded as PDF** (CAD files are not accepted).

## What was and was not tested before you got this

**Tested** in a sandbox with real local services: the storage scripts (including that they catch a missing CORS rule and
a public bucket), upload and download links without checksum parameters, the backup script (a normal run, a failing
dump, a cut-short dump, off-server upload, retention and a real restore with identical row counts), the settings generator, and the database hardening: the two logins are created, the API login can read and write but cannot delete audit entries or records, cannot drop tables and cannot create tables, and a deliberately weakened permission is caught.

**Not tested, because it needs the real machines:** building the Docker image, Caddy and the live certificate,
Contabo Object Storage's own behaviour (whether it accepts the CORS call and these signed links; the self-test in
Part 6 answers this), how many network hops sit between a visitor and the API (affects per-visitor rate limiting),
and the health-check path (`/api/v1/health` is assumed), and the Docker build itself (`pnpm build` is assumed to work inside the image).
