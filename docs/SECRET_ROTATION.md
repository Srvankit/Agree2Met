# Secret Generation & Rotation Procedure (12B.3)

Agree2Met uses cryptographically random 64-byte (128 hex character) secrets generated directly on the host via `ops/generate-secrets.mjs` (which refuses to run inside CI or print secret values to stdout/logs).

```bash
# Initial generation from .env.production.example into git-ignored .env.production (mode 0600)
node ops/generate-secrets.mjs --out .env.production

# Targeted key rotation on an existing .env.production
node ops/generate-secrets.mjs --out .env.production --rotate --keys JWT_ACCESS_SECRET,JWT_REFRESH_SECRET
```

---

## Impact of Rotating Each Secret

| Secret / Credential | What It Protects | What Breaks / Changes Immediately Upon Rotation | Post-Rotation Action & Downtime |
|---|---|---|---|
| `JWT_ACCESS_SECRET` | Signs short-lived 15m `access_token` cookies (`HttpOnly`, `Secure`, `SameSite=Strict`) and bearer access tokens | Every active `access_token` signed with the old key immediately fails signature verification with `401`. Browsers automatically refresh using their `refresh_token` if `JWT_REFRESH_SECRET` was not rotated. | Restart `api`. Active users seamlessly refresh within 1 request unless `JWT_REFRESH_SECRET` also rotated. |
| `JWT_REFRESH_SECRET` | Signs 14-day `refresh_token` cookies (`Path: /api/v1/auth`) stored alongside DB `UserSession` records | **All active user sessions on all devices are immediately logged out** because `/api/v1/auth/refresh` fails JWT signature verification. Double-submit `csrf_token` cookies are replaced on next login. | Restart `api`. Recommended for incident response / compromise. Also run `UPDATE user_sessions SET is_revoked = true WHERE is_revoked = false;` if immediate DB-level invalidation is desired. |
| `POSTGRES_PASSWORD` | PostgreSQL authentication for `api`, `pdf-worker`, `email-worker`, `cron-worker`, and `migrate` | Existing DB connections stay open briefly until pool reconnect; any new connection using the old password fails authentication. | First run `ALTER USER agree2met WITH PASSWORD '<new>';` inside running `postgres` container, then update `.env.production` and recreate `postgres` + dependent services (`api`, all workers). Brief (~5s) API/worker reconnect window. |
| `REDIS_PASSWORD` | Redis authentication for BullMQ queues, rate limiting, and AI caches | New connections fail `NOAUTH`; existing connections drop on container recreate. Queued jobs remain safely persisted in Redis AOF (`appendonly yes`). | Update `.env.production` and run `docker compose -f docker-compose.prod.yml up -d --force-recreate redis api pdf-worker email-worker cron-worker`. Brief (~5s) queue reconnect. |
| `OPS_TOKEN` | Bearer token protecting internal detailed `/health/ready` diagnostics | Monitoring probes using the old token receive minimal status or `401`/`403` until updated. | Update uptime monitor headers immediately before or alongside recreating `api`. Zero user impact. |
| `STORAGE_ACCESS_KEY` / `STORAGE_SECRET_KEY` | S3 / Cloudflare R2 API authentication & SigV4 presigned download/preview URLs | Previously issued presigned attachment/PDF download URLs (short TTL, typically minutes) fail signature checks immediately once the old key is revoked in R2/S3. User sessions are unaffected. | Create new API token in R2/S3 -> update `.env.production` -> recreate `api` & workers -> verify preflight -> revoke old R2/S3 token (zero downtime). |
| `SMTP_USER` / `SMTP_PASS` | Outbound transactional email relay (verification, signing invites, reminders) | Queued emails fail delivery and move to BullMQ retries until valid credentials are loaded. Signed-in sessions and existing signing links remain valid. | Issue new SMTP API key -> update `.env.production` -> recreate `api` & `email-worker` -> requeue any failed jobs via `docker compose -f docker-compose.prod.yml exec api node ops/requeue-failed-jobs.mjs --requeue-all --confirm` -> revoke old key. |

## Tokens Unaffected by Server Secret Rotation

- **Email Verification, Password Reset, Organization Invitation, and Public Signing Access Tokens**: Stored as random SHA-256 digests in PostgreSQL (`EmailVerificationToken`, `PasswordResetToken`, `OrganizationInvitation`, `SignerSession`/`SignatureRequest`), NOT signed by `JWT_ACCESS_SECRET` or `JWT_REFRESH_SECRET`. Rotating JWT secrets does **not** invalidate pending agreement signing links or email invitations.
- **Double-submit CSRF Token (`csrf_token` cookie)**: Random 32-byte value bound to each `UserSession`. Rotated automatically per login (`JWT_REFRESH_SECRET` rotation issues new sessions and CSRF cookies).

## Emergency Compromise Checklist

1. Rotate compromised keys in `.env.production` (`node ops/generate-secrets.mjs --out .env.production --rotate --keys ...`).
2. Revoke external provider keys (R2, SMTP, AI provider) in the provider dashboard after deploying new credentials.
3. For suspected session theft, revoke all DB sessions in `postgres`: `UPDATE "user_sessions" SET is_revoked = true WHERE is_revoked = false;`.
4. Run `docker compose -f docker-compose.prod.yml up -d --force-recreate` and verify `docker compose -f docker-compose.prod.yml exec api node dist/ops/preflight.js`.
