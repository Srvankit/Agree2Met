# Agree2Met — RC-4 Final CI Closure Report

**Repository:** `Srvankit/Agree2Met`  
**Branch / PR:** `release/rc4-acceptance` → PR [#57](https://github.com/Srvankit/Agree2Met/pull/57) (base `main` `8790c01`)  
**Closure Head SHA (code/tests):** `f41406ebc69d73701d05ee740d3c8bf04b9d915e`  
**Date:** 2026-12-26

---

## 1. Closure Work Completed

1. **Nondeterministic visual baselines resolved (`aae28a4`, `f41406e`):**
   - Tightened `dateMask` in `e2e/a11y-responsive.spec.ts` to mask only `small`, `tbody tr td:nth-child(7)` (`DEADLINE`), and `tbody tr td:nth-child(8)` (`CREATED`), keeping `ACM-2026-*` reference numbers visible.
   - Identified the exact root cause of persistent `"Signed in to Agree2Met"` toasts: `client/src/context/Workspace.jsx` renders a custom status toast (`role="status"` with `button[aria-label="Dismiss"]`) separate from Sonner. Updated `dismissTransientToasts(page)` to dismiss **both** systems and assert count `0` without fixed sleeps or CSS hiding.
   - Regenerated all `10` Linux PNG candidates in run [`51840309072`](https://github.com/Srvankit/Agree2Met/actions/runs/51840309072) (`2m35s`, verified on a second pass without `--update-snapshots`). Visually confirmed `03`–`05` are toast-free and `06` displays `ACM-2026-062`..`057`. Zero PNGs auto-committed.

2. **Gitleaks full-history scan resolved (`59fdbcf`):**
   - Verified every one of the `14` historical `generic-api-key` findings individually (`0` real secrets).
   - Added `.gitleaksignore` listing only those exact `14` fingerprints and passed `--gitleaks-ignore-path /code/.gitleaksignore` in `.github/workflows/prod-images.yml`.
   - Verified locally: full-history scan (`343` commits) exited `0`; synthetic non-stopword canary in an isolated temporary repo exited `1` (`leaks found: 1`).
   - Verified remotely: **Gitleaks PASS** in run [`51839059906`](https://github.com/Srvankit/Agree2Met/actions/runs/51839059906).

3. **OSV-Scanner failure diagnosed completely (`51839059906`):**
   - Expiry check **PASS** (`GHSA-mrhx-c7xc-m3w5` per ADR-028, expires `2027-02-14`).
   - Lockfile scan **FAIL (exit `1`)** with **`21` findings**, **all** verified `"dev": true` in `server/package-lock.json` (`19`) and `client/package-lock.json` (`2`).
   - Verified **0** production runtime vulnerabilities (`npm ls --omit=dev --all` has zero matches for `vitest`, `vite@5.4.21`, `esbuild@0.21.5`, `glob`, `minimatch`, or `parse5`).
   - **`Production Stack Smoke`** was **SKIPPED** solely due to OSV-Scanner exit `1`. No broad ignores or unapproved major dependency upgrades were applied.

4. **Temporary performance exceptions registered (`e45a340`):**
   - Recorded `64/64` verified Linux Lighthouse measurements (`51835530407`) and the `4` temporary mobile LCP/score exceptions in [RC4_PERFORMANCE_EXCEPTION_REGISTER.md](./RC4_PERFORMANCE_EXCEPTION_REGISTER.md) without weakening release targets or starting Wave 5.

---

## 2. Outstanding Owner Decisions to Complete PR #57

1. **OSV-Scanner dev-only advisories:** Choose Option A (upgrade devDeps), Option B (split blocking prod vs advisory dev scan), or Option C (expiring ADR entries) to unblock and run `Production Stack Smoke`.
2. **Visual baselines:** Approve the `10` refreshed Linux candidate PNGs (`51840309072`, `e2e-linux-snapshots`) so they can be committed to `e2e/a11y-responsive.spec.ts-snapshots/` (turning `Accessibility & Responsive` GREEN).
3. **Temporary performance exceptions & PR review:** Confirm temporary exceptions and provide the required `1` approving review on PR #57 before merging.

*(No PR merged, no `main` modified, PR #55 and PR #56 untouched, `bullmq@^6.9.0` preserved, Phase 12C excluded, no production deployment performed.)*
