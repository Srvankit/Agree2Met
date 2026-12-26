# Agree2Met — RC-4 Visual Baseline Candidate Review

**Workflow Run:** [51840309072](https://github.com/Srvankit/Agree2Met/actions/runs/51840309072) (`ubuntu-latest`, Playwright Chromium, commit `f41406e`, artifact-only — **NOT committed automatically**)  
**Artifact:** `e2e-linux-snapshots` (`10` PNGs, `retention-days: 7`)  
**Verification:** Workflow regenerated all `10` Linux PNGs **and** passed a second run **without** `--update-snapshots` (`2m35s`).  
**Application Equivalence:** `client/src/` and `client/dist/client/` chunk hashes (`index-Bi1omxY8.js`, `Shell-CHg8e1T2.js`, `styles-CyIU9cYO.css`) are **byte-identical** after the `8dddff9`/`55c944b` devDep upgrades.  
**Contact Sheet Generated:** `contact-sheet-rc4-51840309072.png` (`905,931` bytes, 2×5 labeled grid, stored in session artifact scratch directory; NOT committed to repo).

---

## 1. Candidate-by-Candidate Review Inventory

| Baseline PNG | Dimensions | Prior Bytes (`51833757475`) | **New Bytes (`51840309072`)** | Visual Inspection Result | Recommendation |
| --- | :---: | :---: | :---: | --- | --- |
| `01-landing-chromium-linux.png` | `1280x800` | `99,582` | `99,582` | Crisp above-the-fold hero, clean typography & preview frame | Approve candidate |
| `02-login-chromium-linux.png` | `1280x800` | `98,209` | `98,209` | Clean split layout, crisp card, zero overflow | Approve candidate |
| **`03-dashboard-light-chromium-linux.png`** | `1280x800` | `130,360` | **`122,658`** | **FIXED — visually verified toast-free!** Real KPIs (`62`, `0`, `23`, `10`, `16`, `4`) & Recharts | Approve candidate |
| **`04-dashboard-dark-chromium-linux.png`** | `1280x800` | `132,085` | **`124,129`** | **FIXED — visually verified toast-free!** Crisp dark slate theme, real KPIs & charts | Approve candidate |
| **`05-dashboard-mobile-375-chromium-linux.png`** | `375x800` | `43,034` | **`41,578`** | **FIXED — visually verified toast-free!** Clean 375px stack, zero horizontal overflow | Approve candidate |
| **`06-agreements-desktop-chromium-linux.png`** | `1280x800` | `121,261` | **`151,681`** | **FIXED — visually verified!** `ACM-2026-062`..`057` reference numbers 100% visible; only `DEADLINE` (col 7) & `CREATED` (col 8) masked | Approve candidate |
| `07-agreements-mobile-375-chromium-linux.png` | `375x800` | `53,346` | `53,410` | Clean mobile card list, crisp badges | Approve candidate |
| `08-wizard-chromium-linux.png` | `1280x800` | `127,337` | `127,337` | Clean 6-step builder + live document preview | Approve candidate |
| `09-agreement-detail-chromium-linux.png` | `1280x800` | `129,054` | `129,206` | Clean locked banner, tabs, clauses & action rail | Approve candidate |
| `10-signing-portal-chromium-linux.png` | `1280x800` | `21,274` | `21,274` | Clean `"Link unavailable"` state for tokenless `/sign` | Approve candidate |

**Windows baselines:** Preserved untouched; Linux snapshots were generated strictly on `ubuntu-latest`.

## 2. Owner Approval Required

Once approved, commit the `10` candidate `-chromium-linux.png` files onto `release/rc4-acceptance` (which turns `Playwright E2E (Accessibility & Responsive)` from `60/63` to **`63/63` GREEN**).
