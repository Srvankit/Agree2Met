# Agree2Met — RC-4 OSV Dependency Security Remediation Report

**Repository:** `Srvankit/Agree2Met`  
**Branch / PR:** `release/rc4-acceptance` → PR [#57](https://github.com/Srvankit/Agree2Met/pull/57)  
**Owner Decision:** **Option A APPROVED** (targeted compatible `devDependencies` upgrades; zero new OSV exceptions; Option B rejected).  
**Scanner:** `ghcr.io/google/osv-scanner:v1.9.2` with `--config=/src/osv-scanner.toml` across all three lockfiles (`package-lock.json`, `server/package-lock.json`, `client/package-lock.json`).  
**Date:** 2026-12-26

---

## 1. Before-and-After Direct `devDependencies` Matrix

| Package | Workspace | Before | After | Key Transitive Changes | Runtime Exposure |
| --- | --- | :---: | :---: | --- | :---: |
| `vitest` | `server` | `^2.1.8` (`2.1.9`) | **`^4.1.12`** | `vite 5.4.21 → 8.4.6`, `esbuild 0.21.5 → 0.28.2`, `@vitest/mocker 2.1.9 → 4.1.12` | Dev-only (`0` prod tree impact) |
| `@vitest/coverage-v8` | `server` | `^2.1.9` | **`^4.1.12`** | Removed `test-exclude`, `glob@10.5.0`, `minimatch@10.2.6` (replaced by `ast-v8-to-istanbul`) | Dev-only (`0` prod tree impact) |
| `@typescript-eslint/parser` | `server` | `^7.18.0` | **`^8.77.0`** | `minimatch 9.0.9 → 11.0.23` (explicitly supports `eslint ^8.57.0`) | Dev-only (`0` prod tree impact) |
| `@typescript-eslint/eslint-plugin` | `server` | `^7.18.0` | **`^8.77.0`** | Aligns with parser `8.77.0`; preserves `.eslintrc*.json` & `eslint-plugin-security@4.2.1` | Dev-only (`0` prod tree impact) |
| `jsdom` | `client` | `^20.0.3` | **`^28.1.0`** | `parse5 7.3.0 → 8.1.1` (Node `>=24.0.0` compatible; avoids `jsdom@31.3.0` requiring `^24.15.0`) | Dev-only (`0` prod tree impact) |
| `typescript-eslint` | `client` | `^8.73.0` | **`^8.77.0`** | `minimatch 11.0.9 → 11.0.23` | Dev-only (`0` prod tree impact) |

- **Production dependency diffs:** **`SERVER_PROD_DIFFS: 0`**, **`CLIENT_PROD_DIFFS: 0`**.
- **Preserved:** `bullmq@^6.9.0`, `client` `vite: 8.1.7`, `zod` ADR-028 config (`GHSA-mrhx-c7xc-m3w5` → `2027-02-14`), all ESLint security rules, all Vitest configs & assertions, zero `--force` / `--legacy-peer-deps`.

---

## 2. Complete Inventory: 21 Original OSV Findings (18 Unique Rule IDs) → **0 Remaining**

Confirmed identical across CI runs `51839059906` and `51840295849`:

| # | Lockfile | Package (Before) | Advisory / Alias | Severity | Fixed Range | Parent Chain (Before) | Status |
| :---: | --- | --- | --- | :---: | --- | --- | :---: |
| 1 | `server` | `vitest@2.1.9` | `CVE-2026-47429` / `GHSA-5xrq-8626-4rwp` | **CRITICAL** | `>=4.1.0` | direct `devDependency` | **FIXED** (`4.1.12`) |
| 2 | `server` | `vitest@2.1.9` | `CVE-2026-84373` / `GHSA-82fw-gwwq-j7x9` | MODERATE | `>=4.1.11` | direct `devDependency` | **FIXED** (`4.1.12`) |
| 3 | `server` | `@vitest/mocker@2.1.9` | `CVE-2026-84373` / `GHSA-82fw-gwwq-j7x9` | MODERATE | `>=4.1.11` | `vitest@2.1.9` | **FIXED** (`4.1.12`) |
| 4 | `server` | `@vitest/mocker@2.1.9` | `CVE-2026-112949` / `GHSA-qxg6-89mg-rqv8` | MODERATE | `>=4.1.12` | `vitest@2.1.9` | **FIXED** (`4.1.12`) |
| 5 | `server` | `vite@5.4.21` | `CVE-2026-140097` / `GHSA-p4f5-76q4-ffq7` | **CRITICAL** | `>=8.1.7` / `>=7.3.8` / `>=6.4.6` | `vitest@2.1.9` | **FIXED** (`8.4.6`) |
| 6 | `server` | `vite@5.4.21` | `CVE-2026-112942` / `GHSA-587h-7wmj-h5pm` | **HIGH** | `>=8.1.6` / `>=7.3.7` / `>=6.4.4` | `vitest@2.1.9` | **FIXED** (`8.4.6`) |
| 7 | `server` | `vite@5.4.21` | `CVE-2026-39365` / `GHSA-4w7w-66w2-5vf9` | MODERATE | `>=8.0.5` / `>=7.3.2` / `>=6.4.2` | `vitest@2.1.9` | **FIXED** (`8.4.6`) |
| 8 | `server` | `vite@5.4.21` | `CVE-2026-112943` / `GHSA-698v-4r3x-3vcv` | MODERATE | `>=8.1.6` / `>=7.3.7` / `>=6.4.4` | `vitest@2.1.9` | **FIXED** (`8.4.6`) |
| 9 | `server` | `vite@5.4.21` | `CVE-2026-112944` / `GHSA-r825-w8mm-5pxw` | MODERATE | `>=8.1.6` / `>=7.3.7` / `>=6.4.4` | `vitest@2.1.9` | **FIXED** (`8.4.6`) |
| 10 | `server` | `vite@5.4.21` | `CVE-2026-112945` / `GHSA-9jrq-w75r-8gcw` | LOW | `>=8.1.6` / `>=7.3.7` / `>=6.4.4` | `vitest@2.1.9` | **FIXED** (`8.4.6`) |
| 11 | `server` | `vite@5.4.21` | `CVE-2026-112946` / `GHSA-rq7h-c2jc-7f22` | MODERATE | `>=8.1.6` / `>=7.3.7` / `>=6.4.4` | `vitest@2.1.9` | **FIXED** (`8.4.6`) |
| 12 | `server` | `vite@5.4.21` | `CVE-2026-53571` / `GHSA-fx2h-pf6j-xcff` | MODERATE | `>=8.0.16` / `>=7.3.5` / `>=6.4.3` | `vitest@2.1.9` | **FIXED** (`8.4.6`) |
| 13 | `server` | `vite@5.4.21` | `CVE-2026-53632` / `GHSA-v6wh-96g9-6wx3` | MODERATE | `>=8.0.16` / `>=7.3.5` / `>=6.4.3` | `vitest@2.1.9` | **FIXED** (`8.4.6`) |
| 14 | `server` | `esbuild@0.21.5` | `GHSA-67mh-4wv8-2f99` | MODERATE | `>=0.25.0` | `vite@5.4.21` | **FIXED** (`0.28.2`) |
| 15 | `server` | `glob@10.5.0` | `CVE-2026-118773` / `GHSA-3g3m-2fjr-6pw4` | MODERATE | `>=13.0.7` (or removed) | `@vitest/coverage-v8 → test-exclude` | **REMOVED** |
| 16 | `server` | `minimatch@10.2.6` | `CVE-2026-140006` / `GHSA-c859-jr93-m5j4` | MODERATE | `>=11.0.8` (or removed) | `@vitest/coverage-v8 → test-exclude` | **REMOVED** |
| 17 | `server` | `minimatch@10.2.6` | `CVE-2026-118764` / `GHSA-g3hv-75wg-m249` | MODERATE | `>=11.0.1` (or removed) | `@vitest/coverage-v8 → test-exclude` | **REMOVED** |
| 18 | `server` | `minimatch@9.0.9` | `CVE-2026-140006` / `GHSA-c859-jr93-m5j4` | MODERATE | `>=11.0.8` | `@typescript-eslint/parser@7.18.0` | **FIXED** (`11.0.23`) |
| 19 | `server` | `minimatch@9.0.9` | `CVE-2026-118764` / `GHSA-g3hv-75wg-m249` | MODERATE | `>=11.0.1` | `@typescript-eslint/parser@7.18.0` | **FIXED** (`11.0.23`) |
| 20 | `client` | `minimatch@11.0.9` | `CVE-2026-141514` / `GHSA-3924-r96c-gp9w` | LOW | `>=11.0.10` | `typescript-eslint@8.74.0` | **FIXED** (`11.0.23`) |
| 21 | `client` | `parse5@7.3.0` | `CVE-2026-133245` / `GHSA-wp8c-jm64-5g84` | **HIGH** | `>=8.1.1` | `jsdom@20.0.3` | **FIXED** (`8.1.1`) |

*Counts: `21` total findings, `18` unique advisory IDs (`CVE-2026-84373`, `CVE-2026-140006`, and `CVE-2026-118764` each appeared twice).*

---

## 3. Local Verification Evidence

- **`ops/ci/check-osv-expiry.mjs osv-scanner.toml`:** **PASS** (`EXPIRY_RC=0`, `1` active entry `GHSA-mrhx-c7xc-m3w5` → `2027-02-14`).
- **`ghcr.io/google/osv-scanner:v1.9.2`:** **PASS (`OSV_RC=0`, `No issues found`)** across `package-lock.json` (`72` pkgs), `server/package-lock.json` (`565` pkgs), `client/package-lock.json` (`546` pkgs); only `GHSA-mrhx-c7xc-m3w5` filtered per ADR-028.
- **`npm audit`:** `client` → **`0 vulnerabilities`**; `server` → **only `zod@3.25.76` (`GHSA-mrhx-c7xc-m3w5`, ADR-028)**.
- **Server gates (`vitest@4.1.12`):** `typecheck=0`, `build=0`, `lint=0`, `lint:security=0` (`0` errors, `56` warnings), `lint:e2e=0`, `security:scan=0` (`0` secrets, `0` copyleft), **`52/52` test files, `342/342` tests passed** (`148.93s`). Coverage: Lines **`82.36%`**, Statements **`81.76%`**, Functions **`84.4%`**, Branches **`69.52%`**.
- **Client gates (`jsdom@28.1.0`, `parse5@8.1.1`):** `typecheck=0`, `lint=0` (`0` errors, `6` warnings), real-mode `build=0` (**byte-identical chunk hashes:** `index-Bi1omxY8.js` `289.7/85.5 kB`, `Shell-CHg8e1T2.js` `83.8/23.0 kB`, `styles-CyIU9cYO.css` `117.3/17.2 kB`, `74` `.br` sidecars), `verify-client-prod-bundle=0` (`95` JS files, `0` mock keys), **`35/35` test files, `280/280` tests passed** (`--maxWorkers=1`, `106.67s`). Coverage: Lines **`65.84%`**, Statements **`63.79%`**, Functions **`57.82%`**, Branches **`55.98%`**. *(Note: an earlier concurrent run alongside the server suite hit 4 CPU-contention timeouts/races; sequential `--maxWorkers=1` passed 280/280 cleanly with zero code changes.)*
