# Agree2Met Production & Staging Deployment Guide

This guide walks an operator through provisioning an Ubuntu 24.04 LTS server, configuring DNS, email authentication, Cloudflare R2 storage, GitHub Environments, host hardening, initial owner creation, and encrypted backups/monitoring for **Agree2Met**.

> [!IMPORTANT]
> Production containers run plain `node` (`node:24-slim`) with **no `npm`/`npx`/`yarn` binaries** inside runtime images, and production client bundles always compile with `VITE_APP_MODE=real`. Never deploy the `:latest` image tag; all releases deploy exact 40-character commit SHAs (`v*.*.*` tags or explicit `image_sha` dispatch).

---

## 1. Choose & Provision the Server

1. Provision a Linux VPS running **Ubuntu 24.04 LTS (x86_64)**:
   - **Minimum (without ClamAV daemon):** 2 vCPU, 4 GB RAM, 40 GB SSD (plus the 2 GB swap provisioned by `ops/hardening/harden-ubuntu.sh`).
   - **Recommended (with ClamAV malware scanning enabled — `--profile clamav`):** 4 vCPU, 8 GB RAM, 60 GB SSD (ClamAV signature DB requires ~1.5 GB RAM on its own).
2. Provision a separate **staging** server (or isolated host) for `app-staging.<domain>` / `api-staging.<domain>`.
3. SSH in as `root` for initial bootstrap and install **Docker Engine + Docker Compose v2**:

```bash
apt-get update && apt-get install -y ca-certificates curl gnupg git
install -m 0755 -d /etc/apt/keyrings
curl -fsSL https://download.docker.com/linux/ubuntu/gpg | gpg --dearmor -o /etc/apt/keyrings/docker.gpg
chmod a+r /etc/apt/keyrings/docker.gpg
echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.gpg] https://download.docker.com/linux/ubuntu $(. /etc/os-release && echo "$VERSION_CODENAME") stable" > /etc/apt/sources.list.d/docker.list
apt-get update && apt-get install -y docker-ce docker-ce-cli containerd.io docker-compose-plugin
docker compose version
```

---

## 2. Configure DNS Records

Create DNS records pointing to your **production** and **staging** VPS public IPv4 addresses (Caddy on ports `80`/`443` terminates TLS automatically via Let's Encrypt):

| Record Name | Type | Target | Purpose |
|---|---|---|---|
| `app.<domain>` | `A` | `<PROD_VPS_IP>` | Agree2Met web application (`client`) |
| `api.<domain>` | `A` | `<PROD_VPS_IP>` | Express REST API (`api`, cross-subdomain cookies on `.domain`) |
| `www.<domain>` | `A` | `<PROD_VPS_IP>` | Permanent HTTPS redirect to `https://app.<domain>` |
| `app-staging.<domain>` | `A` | `<STAGING_VPS_IP>` | Staging web client |
| `api-staging.<domain>` | `A` | `<STAGING_VPS_IP>` | Staging REST API |

> [!TIP]
> If fronting with Cloudflare DNS, start with DNS-only (**grey cloud**) until Caddy obtains its initial TLS certificates and you verify `https://app.<domain>` and `https://api.<domain>` work directly. If you later enable Cloudflare proxy (**orange cloud**), set SSL/TLS mode to **Full (strict)** and confirm `TRUST_PROXY` depth matches.

---

## 3. Configure Email Provider DNS (SPF / DKIM / DMARC)

Set up a transactional SMTP provider (e.g., Postmark, Resend SMTP, Amazon SES, Mailgun) on a dedicated sending subdomain such as `mail.<domain>`:

1. **SPF (`TXT` record on `@` or `mail.<domain>`):**
   - Example: `v=spf1 include:<provider-spf-domain> ~all`
2. **DKIM (`TXT` or `CNAME` records provided by your ESP):**
   - Add all DKIM selector records and verify status shows **Verified** in the ESP console.
3. **DMARC (`TXT` record on `_dmarc.<domain>`):**
   - Initial rollout policy:
     `v=DMARC1; p=none; rua=mailto:dmarc@<domain>; fo=1`
   - After monitoring delivery reports cleanly for 2+ weeks, tighten to `p=quarantine; pct=100` and eventually `p=reject`.
4. Copy the SMTP host, port (`587`), TLS setting, username/API key, and verified `SMTP_FROM` address for `.env.production`.

---

## 4. Configure Cloudflare R2 Buckets & Durability Rules (12D.3)

Agree2Met requires **two separate private R2 buckets**:
1. **Primary Application Bucket (`agree2met-prod`):** Stores agreement PDFs, executed PDFs, and private attachments. Keep staging in a separate bucket or prefix (`agree2met-staging`).
2. **Separate Backup Bucket (`agree2met-backups`):** Holds encrypted Restic repositories (`ops/backup.sh`). **Never store backups in the primary application bucket.**

### Least-Privilege Tokens
- **App Token (scoped ONLY to `agree2met-prod`):** Grant **Object Read & Write** scoped to bucket `agree2met-prod` (no Account Admin, no R2 Admin, no access to `agree2met-backups`). Note Cloudflare R2 does not implement S3 Bucket ACL APIs; buckets remain private by default with zero public `r2.dev` subdomain enabled.
- **Backup Token (scoped ONLY to `agree2met-backups`):** Grant **Object Read & Write** strictly on `agree2met-backups`.

### Primary Bucket CORS Policy
Configure R2 CORS on `agree2met-prod` so browser PDF/image previews and presigned uploads only work from your exact `app` origin:

```json
[
  {
    "AllowedOrigins": ["https://app.<domain>"],
    "AllowedMethods": ["GET", "PUT", "HEAD"],
    "AllowedHeaders": ["Content-Type", "Content-Length", "Authorization"],
    "ExposeHeaders": ["ETag"],
    "MaxAgeSeconds": 300
  }
]
```

### Bucket Versioning, Lifecycle & Attachment Purge Behavior
- Enable **Object Versioning** (or R2 versioning/lifecycle rules when available on your bucket plan):
  - **Rule 1 — Abort incomplete multipart uploads:** `7 days`.
  - **Rule 2 — Expire noncurrent object versions:** `30` to `90 days` (aligned with backup/dispute retention).
- **How Agree2Met attachment purge interacts with bucket versioning:** When an attachment is soft-deleted and purged via `DeleteObject`, a **versioned** bucket places a delete marker rather than erasing historical byte versions immediately. Noncurrent object versions stay recoverable against accidental or malicious deletion until the lifecycle expiration rule (`30-90 days`) permanently removes them. If handling regulated GDPR/erasure requests requiring immediate physical erasure, purge both the current key and `versionId` markers explicitly or document the lifecycle window in [`docs/PRELAUNCH_LEGAL.md`](./PRELAUNCH_LEGAL.md).

---

## 5. Server Hardening & Directory Bootstrap (12E.3)

1. Generate a dedicated **SSH deploy keypair** (`ed25519`) on your workstation (never reuse personal SSH keys):

```bash
ssh-keygen -t ed25519 -C "agree2met-ci-deploy" -f ./agree2met_deploy_ed25519 -N ""
```

2. Copy the public key to the server (`/tmp/deploy_key.pub`), clone the repository, and run the idempotent hardening script as `root`:

```bash
git clone https://github.com/<owner>/Agree2Met.git /opt/agree2met/app
DEPLOY_USER=deploy \
DEPLOY_SSH_PUBKEY_FILE=/tmp/deploy_key.pub \
SWAP_SIZE=2G \
  bash /opt/agree2met/app/ops/hardening/harden-ubuntu.sh
rm -f /tmp/deploy_key.pub
```

`ops/hardening/harden-ubuntu.sh` idempotently configures:
- Non-root `deploy` user in the `docker` group owning `/opt/agree2met` and `/var/lib/agree2met`
- SSH key-only authentication (`/etc/ssh/sshd_config.d/99-agree2met-hardening.conf`, verified with `sshd -t`)
- `ufw` allowing **only** `22/tcp`, `80/tcp`, and `443/tcp` (Postgres `5432`, Redis `6379`, ClamAV `3310`, API `5000`, Client `3000` are never published)
- `fail2ban` `sshd` jail, `unattended-upgrades`, `systemd-timesyncd` NTP clock sync, `2G` swap (`vm.swappiness=10`)
- Docker daemon log caps (`/etc/docker/daemon.json`: `json-file`, `max-size: 20m`, `max-file: 5`) and weekly `docker image prune -af --filter "until=168h"` timer.

> [!CAUTION]
> Before closing your existing `root` terminal, open a **second** terminal and verify `ssh -i ./agree2met_deploy_ed25519 deploy@<VPS_IP>` succeeds. Also pin the server host key for CI:
> `ssh-keyscan -H -p 22 <VPS_IP> > known_hosts.txt`

---

## 6. Configure GitHub Environments & Secrets (12C)

In GitHub **Settings -> Environments**, create **`staging`** and **`production`**:
- On **`production`**: enable **Required reviewers** (add at least 1 owner/maintainer for manual deploy approval).
- Ensure **Workflow permissions -> Private GHCR package visibility**: `.github/workflows/ghcr-release.yml` pushes private images tagged `ghcr.io/<owner>/agree2met-{api,worker,client}:<40-char-sha>`. Ensure the repository can read/write its GHCR packages cleanly.

Add these **Secrets** and **Variables** to **both** `staging` and `production` environments cleanly with each environment's values:

| Kind | Name | Value |
|---|---|---|
| Secret | `DEPLOY_HOST` | Staging or Production VPS IP / hostname |
| Secret | `DEPLOY_USER` | `deploy` |
| Secret | `DEPLOY_SSH_KEY` | Private key contents from `./agree2met_deploy_ed25519` |
| Secret | `DEPLOY_SSH_KNOWN_HOSTS` | Output of `ssh-keyscan -H <VPS_IP>` |
| Secret | `OPS_TOKEN` | Exact `OPS_TOKEN` configured in host `.env.production` / `.env.staging` |
| Secret | `SMOKE_OWNER_EMAIL` | Dedicated smoke / initial-owner email for post-deploy login verification |
| Secret | `SMOKE_OWNER_PASSWORD` | Password for `SMOKE_OWNER_EMAIL` |
| Variable | `DEPLOY_APP_DIR` | `/opt/agree2met/app` |
| Variable | `DEPLOY_SSH_PORT` | `22` |
| Variable | `STAGING_APP_URL` | *(Staging env only)* `https://app-staging.<domain>` (for OWASP ZAP baseline) |

---

## 7. Generate Secrets & `.env.production`

On the **server** as `deploy` inside `/opt/agree2met/app`:

```bash
cd /opt/agree2met/app
node ops/generate-secrets.mjs --out .env.production
chmod 600 .env.production
```

Edit `.env.production` (`nano .env.production`) and replace every domain/provider placeholder:
- `APP_DOMAIN=app.<domain>`, `API_DOMAIN=api.<domain>`, `WWW_DOMAIN=www.<domain>`
- `CLIENT_URL=https://app.<domain>`, `COOKIE_DOMAIN=.<domain>`, `API_ORIGIN=https://api.<domain>`
- `STORAGE_ORIGIN=https://<account-id>.r2.cloudflarestorage.com`
- `STORAGE_ENDPOINT=https://<account-id>.r2.cloudflarestorage.com`, `STORAGE_REGION=auto`, `STORAGE_BUCKET=agree2met-prod`, `STORAGE_FORCE_PATH_STYLE=false`, `STORAGE_USE_SSL=true`, and your R2 app keys
- `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`
- `TRUST_PROXY=1` (1 hop behind Caddy)
- `REGISTRATION_MODE=invite-only` (default), `AI_PROVIDER=off` (default), `SCANNER_MODE=clamav` (if using ClamAV profile), `PDF_ALLOW_NO_SANDBOX=false`, `PDF_ALLOW_NO_SANDBOX_IN_PROD=false`
- Copy the generated `OPS_TOKEN` into your GitHub Environment secret `OPS_TOKEN`.

---

## 8. First Deployment & Image Release Rules

1. Merge your release commit to `main` -> `.github/workflows/ghcr-release.yml` runs all lint/typecheck/unit/bundle/Gitleaks/OSV-Scanner gates, builds `api`, `worker`, `client` (`VITE_APP_MODE=real`), Trivy-scans all images, pushes them to private GHCR tagged with the 40-character commit SHA, and records immutable `@sha256:` digests in the Job Summary.
2. Trigger deployment using **either**:
   - **Tag release:** `git tag v1.0.0 && git push origin v1.0.0` (deploys to `staging` -> runs OWASP ZAP baseline -> waits for manual approval -> deploys to `production`). Note: `phase-*` tags **never** trigger deploy workflows.
   - **Manual workflow dispatch:** GitHub Actions -> **Deploy to Staging & Production** -> select `staging` or `production` and paste the exact 40-character commit SHA.
3. Internally, `.github/workflows/deploy.yml` executes `/opt/agree2met/app/ops/deploy.sh`, which pulls the SHA images, runs `node dist/ops/preflight.js`, starts Postgres/Redis, applies `node node_modules/prisma/build/index.js migrate deploy` (`migrate` container — never `migrate dev` and never seed), starts `api`, workers, `client`, and `caddy`, gates on `/health/ready` + `OPS_TOKEN` diagnostics + login/`X-API-Version`/owner smoke checks, and automatically rolls back to the previous SHA if readiness or smoke fails.

---

## 9. Create the Initial Owner & Invite Users (`REGISTRATION_MODE=invite-only`)

Because production defaults to `REGISTRATION_MODE=invite-only`, public self-registration without an invitation is ignored/held with anti-enumeration parity. Provision your first administrator via plain `node` inside the running `api` container:

```bash
cd /opt/agree2met/app
read -rsp "Initial owner password: " INITIAL_OWNER_PASSWORD && echo
export INITIAL_OWNER_PASSWORD

docker compose -f docker-compose.prod.yml --env-file .env.production exec -T \
  -e INITIAL_OWNER_PASSWORD="$INITIAL_OWNER_PASSWORD" \
  api node ops/create-initial-owner.mjs \
    --email "owner@<domain>" \
    --name "Organization Owner" \
    --org "Acme Legal" \
    --password-env INITIAL_OWNER_PASSWORD

unset INITIAL_OWNER_PASSWORD
```

### Inviting Additional Team Members
1. Sign in at `https://app.<domain>/login` with the initial owner credentials.
2. Open **Team -> Invite Member**, enter the colleague's email and role (`ADMIN`, `MEMBER`, or `VIEWER`).
3. Share the emailed invitation link (`/accept-invitation?token=...`) or invitation token (users can also register at `/register` using the **Invitation token** field or if their email/domain is explicitly listed in `ALLOWED_SIGNUP_EMAILS` / `ALLOWED_SIGNUP_DOMAINS`).

---

## 10. Enable Nightly Encrypted Backups, Monitoring & External Uptime

1. Configure `/etc/agree2met/backup.env` (from [`ops/backup.env.example`](../ops/backup.env.example)), `/etc/agree2met/restic.pass` (random passphrase, `chmod 600`), and `/etc/agree2met/monitor.env` (from [`ops/monitor.env.example`](../ops/monitor.env.example)):

```bash
sudo install -d -m 700 /etc/agree2met
sudo cp /opt/agree2met/app/ops/backup.env.example /etc/agree2met/backup.env
sudo cp /opt/agree2met/app/ops/monitor.env.example /etc/agree2met/monitor.env
openssl rand -base64 36 | sudo tee /etc/agree2met/restic.pass >/dev/null
sudo chmod 600 /etc/agree2met/backup.env /etc/agree2met/monitor.env /etc/agree2met/restic.pass
# Edit /etc/agree2met/backup.env & monitor.env with your SEPARATE R2 backup bucket + webhook/email
```

2. Install and start the systemd timers (or use [`ops/systemd/agree2met-cron.example`](../ops/systemd/agree2met-cron.example)):

```bash
sudo cp /opt/agree2met/app/ops/systemd/agree2met-*.{service,timer} /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now \
  agree2met-backup.timer \
  agree2met-backup-age-alert.timer \
  agree2met-monitor.timer \
  agree2met-docker-prune.timer
```

3. Run one immediate backup dry-run and confirm status:

```bash
sudo /opt/agree2met/app/ops/backup.sh --env-file /etc/agree2met/backup.env
sudo /opt/agree2met/app/ops/monitor.sh --env-file /etc/agree2met/monitor.env
```

4. **External Free-Tier Uptime Monitoring (12E.2):**
   Register free monitors on **UptimeRobot**, **Better Stack**, or **Freshping** from outside your VPS:
   - **Monitor 1 (Client):** `HTTPS GET https://app.<domain>/login` — check every 5 min, alert if HTTP != `200` or keyword `Sign in` is missing.
   - **Monitor 2 (API Readiness):** `HTTPS GET https://api.<domain>/health/ready` — alert if HTTP != `200`. Do **not** put `OPS_TOKEN` in third-party free external monitors if you don't want external services polling internal service details; rely on `ops/monitor.sh` on the host (with `OPS_TOKEN` / local Docker socket) for internal dependency, cert, disk, backup-age, and queue-depth alerts.

---

## 11. Post-Deploy Verification Checklist

- [ ] `https://app.<domain>` loads the public Landing page (never `/app` directly while logged out) with zero browser console or CSP errors.
- [ ] Unauthenticated `https://app.<domain>/app` redirects cleanly to `/login?redirect=%2Fapp`.
- [ ] Public `curl -s https://api.<domain>/health/ready` returns minimal `{ "status": "ready" }` without service details.
- [ ] Authenticated `curl -s -H "Authorization: Bearer $OPS_TOKEN" https://api.<domain>/health/ready` returns `services: { database: true, redis: true, storage: true, ... }`.
- [ ] `docker ps` shows **only ports 80 and 443** published on Caddy; `postgres`, `redis`, `clamav`, `api`, `client`, and workers have zero host ports.
- [ ] Initial owner login succeeds, cookies carry `HttpOnly; Secure; SameSite=Strict; Domain=.<domain>`, agreement creation + attachment preview + executed PDF generation + notification email work cleanly.
- [ ] `agree2met-backup.timer`, `agree2met-backup-age-alert.timer`, `agree2met-monitor.timer`, and `agree2met-docker-prune.timer` show active in `systemctl list-timers`.
