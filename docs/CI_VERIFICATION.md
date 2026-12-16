# CI Verification Architecture (`prod-images.yml`)

Because a typical developer laptop (7.7 GiB RAM) cannot comfortably run the full 11-container production topology (`postgres`, `redis`, `clamav`, `api`, 3 workers, `client`, `caddy`, `local-s3`, `mailpit`), all container build, security scanning, and full-stack runtime verification is executed automatically on GitHub Actions Linux runners via [`.github/workflows/prod-images.yml`](../.github/workflows/prod-images.yml).

## Triggers & Scope

- **Pull requests** touching `docker/**`, `server/**`, `client/**`, `ops/**`, `docker-compose*.yml`, `e2e/prod-smoke.spec.ts`, `playwright.config.ts`, `package.json`, `package-lock.json`, or the workflow file itself.
- **Push to `main`** matching the same paths.
- **Manual dispatch** (`workflow_dispatch`).
- Pull request runs **never push images** to any registry; all verification happens against freshly built local runner images.
- Every third-party action is pinned to an immutable 40-character commit SHA with minimal `permissions` (`contents: read` globally, `security-events: write` scoped strictly to `build-and-scan`).

---

## Job 1: `build-and-scan` (Timeout: 30 min)

Verifies standalone image construction, size discipline, image hardening, ops CLI packaging, and static/container security:

1. **Multi-stage Layered Image Builds (`api`, `worker`, `client`):**
   - Uses Docker Buildx with per-image GitHub Actions cache (`type=gha,mode=max`).
   - Enforces layered multi-stage images (fails if `< 3` filesystem layers, preventing accidental scratch flattening).
   - Records exact decimal `MB`, binary `MiB`, layer count, and build duration (in seconds) in `$GITHUB_STEP_SUMMARY`.
   - Enforces the `<= 450 MB` (`450,000,000` bytes) cap on `agree2met-api:phase12` and `agree2met-client:phase12`.
2. **In-Image Hardening & Plain-Node CLI Audit (`ops/ci/verify-images.sh`):**
   - Confirms `USER node` (`uid != 0`), valid `HEALTHCHECK` configuration, and `--read-only` root filesystem enforcement (`/app` read-only, `/tmp` writable).
   - Confirms **zero** `npm`, `npx`, `yarn`, or `corepack` executables exist in any production image.
   - Executes production ops CLIs directly with plain `node`:
     - `node dist/ops/preflight.js`
     - `node ops/create-initial-owner.mjs --help`
     - `node ops/requeue-failed-jobs.mjs --help`
     - `node node_modules/prisma/build/index.js --version`
   - Scans `/app` across all three images for forbidden test-only identifiers (`inspect-signing-state`, `set-ai-enabled`, `reset-notification-prefs`, `trigger-due-reminder`, `expire-agreement`, `tamper-agreement`, `setClock`, `resetClock`, `e2e-test-helper`, `prepare-test-env`, `setCustomScannerForTests`, `setProviderForTests`, `dev/test-email`, `host.docker.internal`) and test paths (`*test-support*`, `*dev.routes*`, `*e2e*`).
   - Starts `agree2met-client:phase12` with `--read-only`, `--cap-drop ALL`, `--security-opt no-new-privileges:true`, waits for Docker `healthy`, and verifies `GET /healthz`.
3. **Security Scans & SARIF:**
   - **Trivy** (`--ignore-unfixed`, `CRITICAL,HIGH`, `exit-code: 1`) on `api`, `worker`, and `client` images.
   - **Gitleaks** full git history (`fetch-depth: 0`) secret scan with `--redact`.
   - **OSV-Scanner** on root, `server`, and `client` `package-lock.json` lockfiles.
   - Uploads `security-sarif-reports` artifact on every run (`if: always()`), summarizes finding counts in `$GITHUB_STEP_SUMMARY`, and uploads API Trivy SARIF to GitHub Code Scanning when running on public repositories.

---

## Job 2: `prod-stack-smoke` (Needs: `build-and-scan`, Timeout: 25 min)

Loads the exact built images from `prod-images-tarball` and boots [`docker-compose.prod.yml`](../docker-compose.prod.yml) combined with [`ops/ci/docker-compose.ci-prod.yml`](../ops/ci/docker-compose.ci-prod.yml):

1. **Ephemeral Configuration & Private-Network Helpers:**
   - Generates ephemeral secrets using [`ops/generate-secrets.mjs`](../ops/generate-secrets.mjs) (`--ephemeral --out .env.production`), configures `*.agree2met.localhost` subdomains (`APP_DOMAIN=app.agree2met.localhost`, `API_DOMAIN=api.agree2met.localhost`, `COOKIE_DOMAIN=.agree2met.localhost`, `S3_DOMAIN=s3.agree2met.localhost`), and sets `TLS_DIRECTIVE=tls internal` for Caddy internal TLS.
   - Internal CI services (`local-s3`, `mailpit`, `net-trap`) attach strictly to Compose `internal_net` (plus `proxy_net` for Caddy S3 reverse proxy and `egress_net` for `net-trap`) with **zero host ports published**.
   - Configures bucket privacy and strict CORS via [`ops/ci/setup-ci-bucket.mjs`](../ops/ci/setup-ci-bucket.mjs), executes `migrate`, runs plain-node `dist/ops/preflight.js` (printing the checklist), provisions an initial owner via `ops/create-initial-owner.mjs`, and runs `ops/requeue-failed-jobs.mjs --list --json`.
2. **Host Port Isolation & Health Endpoint Segregation:**
   - Probes `127.0.0.1` ports `5432`, `6379`, `3310`, `9000`, `5000`, and `3000` (must all refuse connections) and ports `80`, `443` (must accept connections via Caddy).
   - Verifies public `GET /health/ready` returns minimal `{ status: 'ok' }` while `Authorization: Bearer $OPS_TOKEN` returns detailed dependency `checks`.
3. **ClamAV & Malware Fail-Closed Proof ([`ops/ci/verify-clamav.mjs`](../ops/ci/verify-clamav.mjs)):**
   - Sends EICAR (`FOUND`) and clean `%PDF-1.4` (`OK`) directly to `clamav:3310` `INSTREAM`.
   - Spawns `agree2met-api` with `NODE_ENV=production SCANNER_MODE=skipped SCANNER_ALLOW_SKIPPED_IN_PROD=false` and asserts non-zero exit (preflight refusal).
4. **Hardened PDF Worker Proof ([`ops/ci/verify-pdf-queue.mjs`](../ops/ci/verify-pdf-queue.mjs)):**
   - Confirms `pdf-worker` runs with Chromium sandbox enabled (`PDF_ALLOW_NO_SANDBOX=false`, `chromium-seccomp.json`).
   - Enqueues a synthetic malicious HTML clause referencing `http://net-trap:8765/...` via BullMQ `pdf-generation-queue`.
   - Verifies `%PDF-` artifact rendered by `pdf-worker`, validates `pdf-lib` page count and SHA-256 parity with PostgreSQL, and asserts `net-trap` recorded **`0` hits**.
5. **Real-Browser Playwright Smoke ([`e2e/prod-smoke.spec.ts`](../e2e/prod-smoke.spec.ts)):**
   - Exercises `/register` (`invite-only` default + anti-enumeration parity), HTTPS login, cross-subdomain cookies (`access_token`, `refresh_token`, `csrf_token` with `Secure`, `SameSite=Strict`, `Domain=.agree2met.localhost`), session persistence across reload, webfont load, theme toggle, `AI_PROVIDER=off` notice, clean PDF + PNG attachment upload & previews (PDF.js `/pdf.worker.min.mjs` `<canvas>` + S3-origin `<img>`), complete email signing via Mailpit -> `/sign#<token>` -> Executed PDF download (`%PDF-`, page count, SHA-256), and Notification Bell mark-read.
   - Asserts **zero** `securitypolicyviolation` events, console errors, uncaught page errors, failed requests, or `>= 500` responses across owner and signer browser contexts.

---

## How to Read Job Summaries & Triage Failures

- **GitHub Actions Summary tab:**
  - `build-and-scan` publishes the **Image Size, Layer Count & Build Time** table (`<= 450 MB` gate status) and **Security Scan Results** (`trivy-*`, `gitleaks`, `osv-scanner` finding counts).
  - `prod-stack-smoke` publishes **Stack Total Boot Time**, **Port Isolation Status**, **Hardened PDF Worker Proof JSON** (`bytes`, `pageCount`, `sha256`, `netTrapCount`), **Executed Signing PDF Proof JSON**, and **`docker stats --no-stream`** idle memory per container.
- **On Any Failure (`if: failure()`):**
  - Logs automatically print the saved **Preflight Checklist** (`/tmp/preflight-checklist.txt`), `docker compose ps -a`, and the tail of every container log.
  - Download workflow artifact `prod-stack-smoke-failure-diagnostics` containing full container logs (`ci-diagnostics/*.log`) and Playwright traces (`e2e/artifacts/prod-smoke-results/`).
