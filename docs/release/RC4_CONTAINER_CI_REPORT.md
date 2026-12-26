# Agree2Met — RC-4 Container CI & Security Scan Report

**Latest Verified Passing Build & Scan Run:** [`51896789841`](https://github.com/Srvankit/Agree2Met/actions/runs/51896789841) (`94dba1a`, `Build, Size Gate & Scan Production Images` **PASS in `2m31s`**)  
**Latest PR Head:** `2da1cdb826b765ec46de5f0c264bc865a78e0a36` (run [`51898077220`](https://github.com/Srvankit/Agree2Met/actions/runs/51898077220) hit Docker Hub `429 Too Many Requests` pulling `node:24-slim`; `docker/` and lockfiles are byte-identical between `94dba1a` and `2da1cdb`)  
**Scanner Versions:** Docker Buildx, Trivy `v0.69.3`, Gitleaks `v8.24.2`, OSV-Scanner `v1.9.2`

---

## 1. Image Builds, Size Gates, Runtime Hardening & Security Scans — **ALL PASS**

| Gate / Image | Result | Evidence |
| --- | :---: | --- |
| `agree2met-api:phase12` build, size gate (`<= 450 MB`), `verify-images.sh` | **PASS** | `115.4 MB` (`15` layers) + `@pinojs`, `get-caller-file` (`6239124`), `argon2` Linux glibc prebuilds (`561a9b2`) |
| `agree2met-worker:phase12` build, `verify-images.sh` | **PASS** | `331.1 MB` (`12` layers) + `argon2` Linux glibc prebuilds (`561a9b2`) |
| `agree2met-client:phase12` build, size gate (`<= 450 MB`), `verify-images.sh` | **PASS** | `89.5 MB` (`12` layers), `VITE_APP_MODE=real`, `0` mock keys |
| Trivy (`CRITICAL,HIGH`, `--ignore-unfixed`) — API / Worker / Client | **PASS (`0/0/0`)** | Zero fixable HIGH/CRITICAL findings across all 3 images |
| Gitleaks full-history secret scan | **PASS** | `14` exact verified placeholder/fixture fingerprints in `.gitleaksignore` (`59fdbcf`); canary confirmed active detection |
| OSV exception expiry check (`ops/ci/check-osv-expiry.mjs`) | **PASS** | `1` active ADR-028 entry (`GHSA-mrhx-c7xc-m3w5` → `2027-02-14`) |
| **OSV-Scanner `v1.9.2` lockfile scan (ALL devDeps included)** | **PASS (`0` issues)** | **`21/21` dev-only findings remediated** via `8dddff9` (server) & `55c944b` (client) — see [RC4_OSV_DEPENDENCY_REMEDIATION_REPORT.md](./RC4_OSV_DEPENDENCY_REMEDIATION_REPORT.md) |
| **`Production Stack Smoke`** | **PENDING FINAL RERUN (`429`)** | `5` real image/harness bugs fixed; infra, migrate, preflight `13/13`, `create-initial-owner`, `/health/ready`, port isolation, ClamAV, Hardened PDF Worker SSRF block, and HTTPS cookies/auth **all verified live** — see [RC4_PRODUCTION_STACK_SMOKE_REPORT.md](./RC4_PRODUCTION_STACK_SMOKE_REPORT.md) |

- **`bullmq@^6.9.0`:** Preserved untouched.
- **No broad exclusions or weakened thresholds.**
