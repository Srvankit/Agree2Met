# Agree2Met Pre-Launch Gate Checklist

> [!CAUTION]
> **Do NOT treat Agree2Met as production-ready or live-deployed until EVERY gate below is executed against real staging/production infrastructure and checked off with recorded evidence.**

## 1. Automated Repository & CI Gates
- [ ] All required CI checks on `main` pass (`.github/workflows/ci.yml`: Lint/Typecheck/Security, Client Tests/Coverage/Bundle `VITE_APP_MODE=real`, Server Tests/Coverage, Playwright suites).
- [ ] `.github/workflows/prod-images.yml` passes cleanly on Linux runner: `api` & `client` `<= 450 MB`, Trivy (`HIGH,CRITICAL`, `--ignore-unfixed`) = 0 fixable findings, Gitleaks = 0 secrets, OSV-Scanner clean, `verify-images.sh` clean, full Compose HTTPS `prod-stack-smoke` + `CSP = 0` + hardened `pdf-worker` (`net-trap = 0`) + ClamAV EICAR proof.
- [ ] `.github/workflows/backup-restore-drill.yml` passes on Linux CI (encrypted Restic `pg_dump -Fc` + S3 manifest -> complete wipe -> restore -> `verifyChain` 100% + S3 SHA-256 parity).
- [ ] `.github/workflows/shellcheck.yml` passes `bash -n` and `shellcheck -S warning` on all `ops/**/*.sh`.
- [ ] `.github/workflows/ghcr-release.yml` builds and publishes signed SHA-tagged images to private GHCR on `main` with digests recorded.

## 2. Staging Infrastructure & Hardware Validation (**Needs Real Staging Server / Owner**)
- [ ] **Linux Staging Load Test & Signing Latency Profile (Pending Staging):** Execute Phase 11D `k6` scenarios on the real staging VPS at 15–50 VUs and verify public signing `/submit` reaches **p95 <= 400 ms** (local Windows laptop baseline was ~670 ms under concurrent load; Linux VPS verification required).
- [ ] **10-Minute Soak Test (Pending Staging):** Run 10-minute sustained load against staging while recording `docker stats` RSS memory series per container (`api`, `pdf-worker`, `email-worker`, `cron-worker`, `client`, `postgres`, `redis`, `caddy`) confirming zero memory leaks or OOM restarts.
- [ ] **Post-Deploy OWASP ZAP Baseline (`.github/workflows/deploy.yml` -> `zap-staging-baseline` artifact):** Passes against `https://app-staging.<domain>` with zero HIGH alerts and all WARN findings reviewed.
- [ ] **Staging Canary & Deployment Smoke:** Deploy exact commit SHA to staging via `deploy.yml`, verify `ops/deploy.sh` automatic rollback drill (intentionally break readiness on test deploy and confirm automatic rollback to prior SHA restores service).

## 3. Backups, Storage Durability & Security Controls (**Needs Real R2 / SMTP / Host**)
- [ ] **Live Nightly Restic Backup & Restore Drill on Staging:** Confirm `ops/backup.sh` writes encrypted snapshots into the **separate** Cloudflare R2 backup bucket (`agree2met-backups`), retention `7d/4w/6m` prunes cleanly, and `ops/restore.sh` restores cleanly onto a staging database + bucket within **RTO <= 30 minutes**.
- [ ] **R2 Versioning & CORS Proof:** Confirm `agree2met-prod` bucket has **Object Versioning** (noncurrent expiry aligned to retention), zero public access, and strict CORS allowing only `https://app.<domain>`.
- [ ] **Backup >26h Alert & Host Monitoring Tested:** Trigger a simulated threshold breach in `ops/backup.sh --check-age` and `ops/monitor.sh` confirming `ALERT_WEBHOOK_URL` / `ALERT_EMAIL` actually delivers alerts to the operator channel.
- [ ] **External Free-Tier Uptime Monitor Tested:** Verify external uptime alerting triggers on downtime and resolves cleanly.
- [ ] **Public vs `OPS_TOKEN` `/health/ready` Verified on Live Edge:** Confirm unauthenticated `GET https://api.<domain>/health/ready` exposes minimal `{ status: "ready" }` only while `Authorization: Bearer $OPS_TOKEN` returns dependency details.
- [ ] **Email Authentication Verified:** Live test email passes **SPF**, **DKIM**, and **DMARC** alignment (`Authentication-Results` header check) without landing in spam.

## 4. Legal, Privacy & Launch Readiness (**Needs Lawyer / Owner**)
- [ ] Legal counsel reviewed [`docs/PRELAUNCH_LEGAL.md`](./PRELAUNCH_LEGAL.md).
- [ ] Placeholder **Terms of Service** and **Privacy Policy** component (`Legal` in [`client/src/pages/Landing.jsx`](../client/src/pages/Landing.jsx), routes [`/terms`](../client/src/routes/terms.tsx) & [`/privacy`](../client/src/routes/privacy.tsx)) replaced with approved legal text.
- [ ] Electronic signature consent notice wording, excluded document types notice, retention periods, and sub-processor disclosures published cleanly.
- [ ] Initial owner provisioned via `ops/create-initial-owner.mjs` (`REGISTRATION_MODE=invite-only`) and GitHub Environment `production` approval gate enabled.
