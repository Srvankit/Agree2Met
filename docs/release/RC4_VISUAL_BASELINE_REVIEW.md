# Agree2Met — RC-4 Visual Baseline Candidate Review

**Workflow Run:** [51833757475](https://github.com/Srvankit/Agree2Met/actions/runs/51833757475) (`ubuntu-latest`, Playwright Chromium, artifact-only — **NOT committed automatically**)  
**Artifact:** `e2e-linux-snapshots` (`10` PNGs, `retention-days: 7`)  
**Verification:** Workflow regenerated all `10` Linux PNGs **and** passed a second run **without** `--update-snapshots` (`2m18s`).

---

## 1. Candidate-by-Candidate Review Inventory

| Baseline PNG | Size (Bytes) | Visual Inspection Result | Recommendation |
| --- | :---: | --- | --- |
| `01-landing-chromium-linux.png` | `99,582` | Crisp above-the-fold hero, clean typography & preview frame | Approve candidate |
| `02-login-chromium-linux.png` | `98,209` | Clean split layout, crisp card, zero overflow | Approve candidate |
| `03-dashboard-light-chromium-linux.png` | `130,360` | **Fixed** (prior run `51832542955` caught blank skeleton `57,885 B`); now renders real metrics (`62`, `0`, `23`, `10`, `16`, `4`) & Recharts! Transient `"Signed in to Agree2Met"` toast visible bottom-right | Approve or dismiss login toast before final commit |
| `04-dashboard-dark-chromium-linux.png` | `132,085` | Crisp dark slate theme, clean metrics & charts; transient login toast visible bottom-right | Approve or dismiss login toast |
| `05-dashboard-mobile-375-chromium-linux.png` | `43,034` | Clean mobile stack, zero horizontal overflow; transient login toast visible | Approve or dismiss login toast |
| `06-agreements-desktop-chromium-linux.png` | `121,261` | Clean table; pink bars are Playwright's `maskDates` matching `ACM-2026-*` reference numbers + `CREATED` dates | Approve candidate (optional future selector tightening to date column only) |
| `07-agreements-mobile-375-chromium-linux.png` | `53,346` | Clean mobile card list, crisp badges | Approve candidate |
| `08-wizard-chromium-linux.png` | `127,337` | Clean 6-step builder + live document preview | Approve candidate |
| `09-agreement-detail-chromium-linux.png` | `129,054` | Clean locked banner, tabs, clauses & action rail | Approve candidate |
| `10-signing-portal-chromium-linux.png` | `21,274` | Clean `"Link unavailable"` state for tokenless `/sign` | Approve candidate |

**Windows baselines:** Preserved untouched; Linux snapshots were generated strictly on `ubuntu-latest`.

## 2. Owner Approval Required

Once approved, commit the `10` candidate `-chromium-linux.png` files onto `release/rc4-acceptance` (which turns `Playwright E2E (Accessibility & Responsive)` from `60/63` to **`63/63` GREEN**!).
