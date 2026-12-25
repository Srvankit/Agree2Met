# Agree2Met — RC-4 Branch Reconciliation & PR Integration Plan

**Source:** Non-mutating `git merge-base`, `git log`, `git diff`, and read-only `gh pr list` as of `2026-12-26`.

---

## 1. Verified Branch Ancestry Table

| Branch | Exact SHA | Relationship to `release/rc4-acceptance` | Action |
| --- | --- | --- | --- |
| `origin/main` | `8790c01e81e371342ffe64952d4511c7d396df18` | **Ancestor (`MAIN_INTEGRATED=0`)** — zero remote divergence | Base PR target |
| `phase/12a-containers` (PR #55) | `d71dff0a2a42d3ab8db03ecd3131ab185dcabbab` | **Ancestor (`12A_IS_ANCESTOR=0`)** — **100% included** | Do NOT merge separately after RC-4 |
| `feat/frontend-transformation` | `6c7e37d3f18523903306051730775f5726ad8754` | **Ancestor (`FEAT_IS_ANCESTOR=0`)** — **100% included** | Preserved untouched |
| `test/rc2-integrated-acceptance` | `50515950af3dca6c43eb4472f2232107b0109a41` | Ancestor | Preserved untouched |
| `perf/rc3-wave1` | `1f7f33148796ed610906d29fe0644fa29b51c034` | Ancestor | Preserved untouched |
| `perf/rc3-wave2` | `7c60eb64f0a781440f90343b06649eff21402963` | Ancestor | Preserved untouched |
| `perf/rc3-wave3` | `7335f39c6039d00b759cfb528d84d19e85ecf593` | Ancestor | Preserved untouched |
| `perf/rc3-wave4` | `09a6d8215b6e32f1f53f8d1840d886b64476feee` | Ancestor | Preserved untouched |
| `release/rc4-acceptance` (PR [#57](https://github.com/Srvankit/Agree2Met/pull/57)) | Remote `0177719` (CI verified) | **Release candidate (`origin/main` + `12A` + `feat/frontend-transformation` + RC-2/3/4)** | Open PR #57 → `main` (**NOT merged**) |
| `phase/12c-deploy-ops` (PR #56) | `4b63eb085fc941da249c6eb29026b74223449beb` | **NOT ancestor (`12C_IS_ANCESTOR=1`)** — **8 unique commits / 37 files** | **Defer until AFTER RC-4 merges** |

---

## 2. Recommended Handling of Open Pull Requests (Owner Action Only)

- **PR #55 (`phase/12a-containers` → `main`):** **Superseded once `release/rc4-acceptance` merges**, because `phase/12a-containers` is a strict ancestor of `release/rc4-acceptance`. Do **not** merge PR #55 separately (avoids redundant CI / duplicate merge); close PR #55 with reference to the merged RC-4 PR.
- **PR #56 (`phase/12c-deploy-ops` → `main`):** **Keep open & paused** until RC-4 lands on `main`, then rebase/merge the **8 unique commits** (`bc40c17`, `8096c96`, `28deec1`, `fa5cc62`, `c3cae24`, `43ea6f2`, `66b51a5`, `4b63eb0` — 37 files: `backup-restore-drill.yml`, `deploy.yml`, `ghcr-release.yml`, `shellcheck.yml`, `ops/backup*`, `ops/deploy.sh`, `ops/monitor*`, `ops/restore.sh`, `ops/hardening/`, `ops/systemd/`, `docs/DEPLOYMENT.md`, `RUNBOOK.md`, `LAUNCH_CHECKLIST.md`, `PRELAUNCH_LEGAL.md`, `/health/ready` `OPS_TOKEN` gating) cleanly onto the new `main`, verifying `ops/ci/verify-images.sh` (2-line diff) and `server/src/config/env.ts` (1-line diff).
- **Dependabot PRs (#28–#54):** **Defer until after RC-4 merges**; several are major breaking bumps (`zod` v4 in server, `@prisma/client` v7, `ioredis` v6, `recharts` v3, `pino` v10, `vitest` v5, `jsdom` v31) that must be evaluated individually after release stabilization.

## 3. Recommended Integration Sequence

1. Owner approves pushing `release/rc4-acceptance` and running `ci.yml`, `prod-images.yml`, `linux-perf-benchmark.yml`, and `update-e2e-snapshots.yml`.
2. Review & approve Linux benchmark results (or permanent performance exceptions) and Linux visual baselines.
3. Merge `release/rc4-acceptance` → `main` (close superseded PR #55).
4. Rebase & open/update PR #56 (`phase/12c-deploy-ops` 8 unique commits) onto new `main`, run `shellcheck.yml`, `backup-restore-drill.yml`, `ghcr-release.yml`, and staging deploy.
5. Evaluate Dependabot PRs individually post-launch.
