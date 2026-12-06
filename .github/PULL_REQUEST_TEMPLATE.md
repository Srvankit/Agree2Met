## Summary

Describe what changed and why. Link any related issue, ADR, or phase requirement.

## Type of Change

- [ ] Bug fix (non-breaking change addressing an issue)
- [ ] Security / authorization hardening
- [ ] Feature / domain behavior update
- [ ] Documentation / CI / test infrastructure

## Verification Checklist

- [ ] `npm --prefix server run lint` & `npm --prefix server run lint:e2e` & `npm --prefix server run lint:security` pass (0 errors)
- [ ] `npm --prefix server run typecheck` & `npm --prefix client run typecheck` pass
- [ ] `npm --prefix server test` passes against isolated `agree2met_test`
- [ ] `npm --prefix client test` passes
- [ ] New or updated automated regression tests cover the change
- [ ] Any new environment variable is documented in `.env.example` / `server/.env.test.example` (no real secrets committed)
- [ ] Prisma migrations (if any) are backward-compatible and tested cleanly
