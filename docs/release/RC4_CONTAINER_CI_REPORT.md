# Agree2Met — RC-4 Container CI & Security Scan Report

**Workflow Runs:**
- [51835530440](https://github.com/Srvankit/Agree2Met/actions/runs/51835530440) (`0177719`, pre-`.gitleaksignore`)
- [51839059906](https://github.com/Srvankit/Agree2Met/actions/runs/51839059906) (`e45a340`, with `.gitleaksignore`; `client/`, `server/`, and `docker/` byte-identical to `0177719` and `f41406e`)

**Runner:** `ubuntu-latest`, Docker Buildx, Trivy `v0.69.3`, Gitleaks `v8.24.2`, OSV-Scanner `v1.9.2`

---

## 1. Image Builds, Size Gates, Runtime Hardening & Trivy Results

| Image | Size (Decimal / Binary) | Layers | Size Gate (`<= 450 MB`) | `verify-images.sh` | Trivy (`CRITICAL,HIGH`, `--ignore-unfixed`) |
| --- | :---: | :---: | :---: | :---: | :---: |
| **`agree2met-api:phase12`** | **`115.4 MB`** / `110.1 MiB` | `15` | **PASS** | **PASS (CLEAN)** | **`0` findings (PASS)** |
| **`agree2met-worker:phase12`** | **`331.1 MB`** / `315.7 MiB` | `12` | Recorded | **PASS (CLEAN)** | **`0` findings (PASS)** |
| **`agree2met-client:phase12`** | **`89.5 MB`** / `85.3 MiB` | `12` | **PASS** | **PASS (CLEAN)** | **`0` findings (PASS)** |

- **Historical worker Trivy failure:** **RESOLVED (`0` findings in `trivy-worker.sarif`).**
- **Client Dockerfile fix (`0177719`):** Added `COPY client/scripts/precompress-assets.mjs` + `COPY client/server-prod-utils.mjs` in the `build` stage only (zero runtime bloat).
- **`bullmq@^6.9.0`:** Preserved untouched.

---

## 2. Gitleaks Full-History Secret Scan — **PASS (Run `51839059906`)**

- Narrow `.gitleaksignore` added in commit `59fdbcf` containing **only the exact 14 verified historical false-positive / placeholder fingerprints** (zero wildcard or path-level ignores).
- Explicit `--gitleaks-ignore-path /code/.gitleaksignore` passed in `.github/workflows/prod-images.yml` (`ghcr.io/gitleaks/gitleaks:v8.24.2`).
- **Local verification:** Full-history scan (`343` commits) exited **`0`** (`no leaks found`). Synthetic non-stopword canary test in an isolated temporary repo exited **`1`** (`leaks found: 1`), confirming active detection for all new leaks.
- **Remote CI verification (`51839059906`):** **PASS** (full-history scan exited `0`).

| Rule | File & Line(s) | Commit | Count | Classification |
| --- | --- | --- | :---: | --- |
| `generic-api-key` | `ops/monitor.env.example:6` | `fa5cc623` | `1` | Placeholder (`API_CONTAINER`) in `.env.example` |
| `generic-api-key` | `.github/workflows/prod-images.yml:378` | `22dad0d3` | `1` | CI-only ephemeral test key |
| `generic-api-key` | `server/tests/unit/preflight-prod.test.ts:21,22,87,88` | `3e21c1aa` | `4` | Unit test fake hex fixtures |
| `generic-api-key` | `.env.production.example:34,37,55` | `ec4530a2` | `3` | Template placeholders (rejected at runtime by `preflight.ts`) |
| `generic-api-key` | `server/tests/integration/collaboration-creator-api.test.ts:421` | `affaa892`, `ba63ee69` | `2` | Integration test sequential hex hash fixture |
| `generic-api-key` | `API_DOCUMENTATION.md:283` | `7cc6f6ea` | `1` | Documentation example placeholder |
| `generic-api-key` | `server/prisma/seed.ts:8,11` | `7cc6f6ea` | `2` | Dev seed placeholder (`phase1_initialized`) |

---

## 3. OSV-Scanner Lockfile Scan — **FAIL (21 Dev-Only Findings; 0 Production Runtime Vulns)**

- **`Verify OSV-Scanner exception expiry dates` (`51839059906`):** **PASS** (`GHSA-mrhx-c7xc-m3w5` filtered per ADR-028, expires `2027-02-14`).
- **`OSV-Scanner lockfile vulnerability scan` (`51839059906`, `osv-scanner.sarif`):** **FAIL (exit `1`)** with **`21` dev-only findings (`0` production runtime vulnerabilities)**.
- **Production runtime verification (`npm ls --omit=dev --all` + lockfile `"dev": true` check):**
  - **Server production tree:** **0** matches for `vitest`, `vite`, `esbuild`, `glob`, `minimatch`, or `parse5`.
  - **Client production tree:** **0** matches for `vitest`, `glob`, `minimatch`, `parse5`, `vite@5.4.21`, or `esbuild@0.21.5`. (Only `vite@8.1.7` appears as a transitive build dependency, is not flagged, and is stripped from `Dockerfile.client`'s runtime stage.)

| Lockfile | Package@Version (`dev: true`) | Count | Advisory IDs | Dev Dependency Origin |
| --- | --- | :---: | --- | --- |
| `server/package-lock.json` | `vite@5.4.21` | `9` | `CVE-2026-39365`, `CVE-2026-112942`, `CVE-2026-112943`, `CVE-2026-112945`, `CVE-2026-53571`, `CVE-2026-140097`, `CVE-2026-112944`, `CVE-2026-112946`, `CVE-2026-53632` | `vitest@2.1.9` / `vite-node@2.1.9` |
| `server/package-lock.json` | `vitest@2.1.9` | `2` | `CVE-2026-47429`, `CVE-2026-84373` | direct `devDependency` |
| `server/package-lock.json` | `@vitest/mocker@2.1.9` | `2` | `CVE-2026-84373`, `CVE-2026-112949` | `vitest@2.1.9` |
| `server/package-lock.json` | `esbuild@0.21.5` | `1` | `GHSA-67mh-4wv8-2f99` | `vite@5.4.21` (under `vitest@2.1.9`) |
| `server/package-lock.json` | `glob@10.5.0` | `1` | `CVE-2026-118773` | `test-exclude` (under `@vitest/coverage-v8`) |
| `server/package-lock.json` | `minimatch@10.2.6` | `2` | `CVE-2026-140006`, `CVE-2026-118764` | `test-exclude` (under `@vitest/coverage-v8`) |
| `server/package-lock.json` | `minimatch@9.0.9` | `2` | `CVE-2026-140006`, `CVE-2026-118764` | `eslint@8` / `@typescript-eslint@7` / `glob@10.5.0` |
| `client/package-lock.json` | `minimatch@11.0.9` | `1` | `CVE-2026-141514` | `typescript-eslint@8.74.0` |
| `client/package-lock.json` | `parse5@7.3.0` | `1` | `CVE-2026-133245` | `jsdom@20.0.3` |

### Owner Decision Options to Unblock `Production Stack Smoke`
1. **Option A (Recommended — Cleanest):** Upgrade flagged `devDependencies` (`server`: `vitest` / `@vitest/coverage-v8` + `eslint` / `@typescript-eslint` overrides where safe; `client`: `jsdom` + `typescript-eslint`) in a focused follow-up PR/commit and re-run `prod-images.yml`.
2. **Option B (Fastest, zero prod-scan weakening):** Keep full-lockfile scan advisory or split into a blocking production-dependencies OSV scan (`--lockfile` / exported prod SBOM or `osv-scanner` prod-only mode) plus a separate non-blocking dev-tooling audit report, so runtime vulnerabilities remain strictly blocking while dev-only tooling doesn't block `Production Stack Smoke`.
3. **Option C:** Add narrow, expiring (`<= 60` days) `[[IgnoredVulns]]` entries in `osv-scanner.toml` referencing an ADR documenting why each dev-only advisory is unreachable in production images.

*(No option was applied unilaterally without owner approval.)*

---

## 4. Downstream Job Status

- **`Production Stack Smoke` (Compose + Caddy TLS + Playwright + Hardened PDF + ClamAV):** **SKIPPED** (strictly because `OSV-Scanner lockfile vulnerability scan` exited `1`; **NOT** passed).
