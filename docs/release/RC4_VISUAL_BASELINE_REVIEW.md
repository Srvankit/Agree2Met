# Agree2Met — RC-4 Visual Baseline Candidate Review

**Workflow Run:** [51840309072](https://github.com/Srvankit/Agree2Met/actions/runs/51840309072) (`ubuntu-latest`, Playwright Chromium, commit `f41406e`, artifact-only — **NOT committed automatically**)  
**Previous Runs:** `51833757475` (`a7ac4fa`, had login toast + `ACM-2026-*` masked), `51839195186` (`e45a340`, fixed `ACM-2026-*` mask; toast still present)  
**Artifact:** `e2e-linux-snapshots` (`10` PNGs, `retention-days: 7`)  
**Verification:** Workflow regenerated all `10` Linux PNGs **and** passed a second run **without** `--update-snapshots` (`2m35s`).

---

## 1. Candidate-by-Candidate Review Inventory

| Baseline PNG | Prior Bytes (`51833757475`) | **New Bytes (`51840309072`)** | Visual Inspection Result | Recommendation |
| --- | :---: | :---: | --- | --- |
| `01-landing-chromium-linux.png` | `99,582` | `99,582` | Crisp above-the-fold hero, clean typography & preview frame | Approve candidate |
| `02-login-chromium-linux.png` | `98,209` | `98,209` | Clean split layout, crisp card, zero overflow | Approve candidate |
| **`03-dashboard-light-chromium-linux.png`** | `130,360` | **`122,658`** | **FIXED — visually verified toast-free!** Real KPIs (`62`, `0`, `23`, `10`, `16`, `4`) & Recharts | Approve candidate |
| **`04-dashboard-dark-chromium-linux.png`** | `132,085` | **`124,129`** | **FIXED — visually verified toast-free!** Crisp dark slate theme, real KPIs & charts | Approve candidate |
| **`05-dashboard-mobile-375-chromium-linux.png`** | `43,034` | **`41,578`** | **FIXED — visually verified toast-free!** Clean 375px stack, zero horizontal overflow | Approve candidate |
| **`06-agreements-desktop-chromium-linux.png`** | `121,261` | **`151,681`** | **FIXED — visually verified!** `ACM-2026-062`..`057` reference numbers 100% visible; only `DEADLINE` (col 7) & `CREATED` (col 8) masked | Approve candidate |
| `07-agreements-mobile-375-chromium-linux.png` | `53,346` | `53,410` | Clean mobile card list, crisp badges | Approve candidate |
| `08-wizard-chromium-linux.png` | `127,337` | `127,337` | Clean 6-step builder + live document preview | Approve candidate |
| `09-agreement-detail-chromium-linux.png` | `129,206`* | `129,206` | Clean locked banner, tabs, clauses & action rail | Approve candidate |
| `10-signing-portal-chromium-linux.png` | `21,274` | `21,274` | Clean `"Link unavailable"` state for tokenless `/sign` | Approve candidate |

*\*Prior `51833757475` snapshot was `129,054` bytes; `51840309072` is `129,206` bytes.*

**Fixes Applied (`aae28a4` + `f41406e` in `e2e/a11y-responsive.spec.ts`):**
- Narrowed `dateMask` to `small`, `tbody tr td:nth-child(7)`, and `tbody tr td:nth-child(8)` so `ACM-2026-*` reference numbers stay unmasked.
- Updated `dismissTransientToasts(page)` to dismiss **both** the Workspace status toast (`role="status"` containing `button[aria-label="Dismiss"]`, rendered by `client/src/context/Workspace.jsx`) and Sonner toasts (`[data-sonner-toast]`), asserting count `0` for both and `getByText('Signed in to Agree2Met')` count `0` (no fixed sleeps, no CSS hiding).

**Windows baselines:** Preserved untouched; Linux snapshots were generated strictly on `ubuntu-latest`.

## 2. Owner Approval Required

Once approved, commit the `10` candidate `-chromium-linux.png` files onto `release/rc4-acceptance` (which turns `Playwright E2E (Accessibility & Responsive)` from `60/63` to **`63/63` GREEN**).
