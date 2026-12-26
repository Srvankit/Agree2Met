# Agree2Met Frontend 2.0 — Safe Branch Integration Plan (UI Phase 10)

> **Policy:** Read-only planning document. **NO merges, rebases, pushes, or branch deletions were executed.**

---

## 1. Verified Git Ancestry (Measured Directly)

| Reference | Merge Base with `feat/frontend-transformation` | Divergence (`other...HEAD`) | Relationship |
|---|---|---|---|
| `main` (`3b3b0342`) | `3b3b0342` | `0` behind / **`93` ahead** | Strict fast-forward descendant |
| `phase/12a-containers` (`d71dff0a`) | `d71dff0a` | `0` behind / **`41` ahead** | Strict fast-forward descendant (clean branch base!) |
| `phase/12c-deploy-ops` | `b638af78` | **`8` behind / `59` ahead** | Diverged (`12c` branched earlier before `12a` + frontend work) |

---

## 2. Recommended Safe Integration Sequence

1. **Resolve Backend Security Blocker First (Separate PR):**
   - Fix `getCategoryTemplateClauses(categoryId)` (`server/src/services/agreement.service.ts:1738`) on a dedicated backend security branch with cross-tenant regression tests.
2. **Finish Phase 12A CI Stabilization (PR #55 — `phase/12a-containers`):**
   - Do **not** mix Frontend 2.0 into PR #55 until PR #55's Trivy/container/smoke checks are resolved and merged (or explicitly superseded).
3. **Open Dedicated Frontend PR (`feat/frontend-transformation` → `main` or `phase/12a-containers`):**
   - Because `feat/frontend-transformation` is `0` behind `phase/12a-containers` and `main`, a merge/PR introduces **zero rebase conflicts against `main` or `phase/12a-containers`**.
   - **Pre-merge gates:** Run full Playwright E2E suite against isolated `agree2met_test` DB, regenerate approved visual baselines (Linux CI runner for `-chromium-linux.png` + Windows for `-chromium-win32.png`), complete manual NVDA/VoiceOver pass, and replace Privacy/Terms beta placeholders before public launch.
4. **Rebase / Integrate `phase/12c-deploy-ops` (PR #56) Later:**
   - Only after `main` contains the merged `12a` + backend security fix + frontend 2.0 PR, rebase `phase/12c-deploy-ops` onto updated `main` to resolve its 8-commit divergence cleanly.
