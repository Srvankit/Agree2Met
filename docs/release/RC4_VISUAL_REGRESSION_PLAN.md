# Agree2Met — RC-4 Visual Regression Plan & Baseline Inventory

**Status:** **READY LOCALLY / BLOCKED ON LINUX BASELINE REGENERATION APPROVAL**  
**Key Constraint:** **Never regenerate Linux snapshots from Windows screenshots.**

---

## 1. Existing Committed Baseline Inventory (`e2e/a11y-responsive.spec.ts-snapshots/`)

| File Prefix | Linux Baseline | Win32 Baseline | Status |
| --- | --- | --- | --- |
| `01-landing` | Exists | Exists | **OUTDATED** (pre-UI Phase 3 redesign) |
| `02-login` | Exists | Exists | **OUTDATED** (pre-UI Phase 3 redesign) |
| `03-dashboard-light` | Exists | Exists | **OUTDATED** (pre-UI Phase 4 redesign) |
| `04-dashboard-dark` | Exists | Exists | **OUTDATED** (pre-UI Phase 4 redesign) |
| `05-dashboard-mobile-375` | Exists | Exists | **OUTDATED** (pre-UI Phase 4 redesign) |
| `06-agreements-desktop` | Exists | Exists | **OUTDATED** (pre-UI Phase 5 redesign) |
| `07-agreements-mobile-375` | Exists | Exists | **OUTDATED** (pre-UI Phase 5 redesign) |
| `08-wizard` | Exists | Exists | **OUTDATED** (pre-UI Phase 6 redesign) |
| `09-agreement-detail` | Exists | Exists | **OUTDATED** (pre-UI Phase 6 redesign) |
| `10-signing-portal` | Exists | Exists | **OUTDATED** (pre-UI Phase 7 redesign) |

Total committed: **20 PNGs** (`10` `-chromium-linux.png` + `10` `-chromium-win32.png`). Historical baselines preserved until approved replacement.

- **Missing new-route baselines (optional expansion after Linux regeneration):** `/app/documents`, `/app/archive`, `/app/templates`, `/app/deadlines`, `/app/notifications`, `/app/analytics`, `/app/ai`, `/app/team`, `/app/settings`, `/account`, `/forgot-password`, `/reset-password`, `/accept-invitation`, `/status`, 404/error state.
- **`content-visibility: auto` note:** `e2e/a11y-responsive.spec.ts` uses viewport-only `toHaveScreenshot()` (`animations: 'disabled'`, `maxDiffPixelRatio: 0.025`), so above-the-fold `01-landing.png` paints normally. Any future `fullPage: true` landing capture **must** scroll top-to-bottom first (as done in `capture_wave4_screenshots.mjs`).

---

## 2. Final Visual Verification Matrix (Synthetic Data)

- **Fresh local Wave 4 captures (`docs/frontend/screenshots/rc3-wave4/`, 18 PNGs):** `01-landing` (desktop light/dark, mobile light), `02-login`, `03-sign`, `04-dashboard`, `05-agreements`, `06-wizard`, `07-detail`, `08-documents` (desktop light/dark, mobile light). Zero console/hydration errors; zero mobile horizontal overflow.
- **Controlled Linux CI regeneration (`.github/workflows/update-e2e-snapshots.yml`):**
  1. Trigger manually after branch push approval (`gh workflow run update-e2e-snapshots.yml --ref release/rc4-acceptance`).
  2. Workflow now includes `DOCKERHUB_USERNAME`/`DOCKERHUB_TOKEN` auth on all 4 service containers (fixed in RC-4).
  3. Downloads `e2e-linux-snapshots` artifact (`retention-days: 7`) for **side-by-side human visual review** — do **not** auto-commit or widen `maxDiffPixelRatio: 0.025`.
  4. Commit approved `-chromium-linux.png` baselines and re-run full Playwright suite **with** visual comparisons enabled.
