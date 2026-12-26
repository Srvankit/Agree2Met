# Agree2Met — RC-4 Phase 12 Deployment Readiness Handover

**Status:** **NOT DEPLOYED** — Handover inventory distinguishing implemented, locally verified, CI-verified, pending Phase 12C integration, and pending owner production setup.

| Phase 12 Workstream | Implemented | Verified Locally | Verified in CI | Pending / Owner Action |
| --- | :---: | :---: | :---: | --- |
| **Production Dockerfiles (`api`, `client`, `worker`) & sanitised runtime `package.json`** | Yes (12A, in RC-4) | No (heavy builds paused) | Partial (built in PR #55; size gate passed) | Complete `prod-images.yml` on `release/rc4-acceptance` (verify Trivy worker scan, Gitleaks, OSV, `prod-stack-smoke`) |
| **Image Vulnerability Scanning (Trivy, Gitleaks, OSV)** | Yes (12A, in RC-4) | Script unit tests only | Pending worker CVE remediation verification | Confirm zero fixable HIGH/CRITICAL findings in CI |
| **GHCR Release Pipeline & Semver Deploy/Rollback (`ghcr-release.yml`, `deploy.yml`, `ops/deploy.sh`)** | On `phase/12c-deploy-ops` | No | No | Integrate PR #56 after RC-4 merges |
| **Encrypted Restic Backups & Restore Drill (`ops/backup.sh`, `ops/restore.sh`, `backup-restore-drill.yml`)** | On `phase/12c-deploy-ops` | No | No | Integrate PR #56 + provision separate backup R2 bucket & `RESTIC_PASSWORD_FILE` |
| **`/health/ready` `OPS_TOKEN` Gating & Host/Queue Monitor (`ops/monitor.sh`)** | On `phase/12c-deploy-ops` | No | No | Integrate PR #56 + configure `ALERT_WEBHOOK_URL` / `ALERT_EMAIL` |
| **Ubuntu Host Hardening (`ops/hardening/harden-ubuntu.sh`) & ShellCheck CI** | On `phase/12c-deploy-ops` | No | No | Provision Ubuntu 24.04 VPS + integrate PR #56 |
| **Production Env, Secrets, TLS, Domain, DNS & R2 Versioning/CORS** | Templates ready (`.env.production.example`) | N/A | N/A | **Owner config:** generate prod secrets, configure domain/TLS (Caddy), R2 bucket versioning + CORS, SPF/DKIM/DMARC SMTP |
| **Database Migration & Initial Owner Bootstrap** | Yes (`prisma migrate deploy`, `ops/create-initial-owner.mjs`) | Yes (`agree2met_test`) | Yes (CI) | Run on prod with `REGISTRATION_MODE=invite-only` |
| **Staging Load Test (`k6`), 10-Min Soak Test & OWASP ZAP Baseline** | Scripts ready (`ops/perf/k6-mixed.js`) | Windows baseline only | No | Execute against real staging VPS post-deploy (`signing /submit p95 <= 400 ms`) |
| **Deployment Guide, Runbook, Launch Checklist & Legal Review Guide** | On `phase/12c-deploy-ops` | Reviewed via `git show` | N/A | Integrate PR #56 + replace `/privacy` & `/terms` placeholders |
