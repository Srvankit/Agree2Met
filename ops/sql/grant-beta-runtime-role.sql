-- Least-privilege runtime grants for the 4 Public Beta v1.0 tables.
-- Run manually AFTER applying 20261228124500_public_beta_v1 on Supabase staging.
-- Zero DDL, zero TRUNCATE, zero ownership changes, zero _prisma_migrations write access.

REVOKE ALL ON TABLE
  public.user_auth_identities,
  public.security_email_outbox,
  public.vault_documents,
  public.storage_deletion_outbox,
  public.oauth_consumed_transactions
FROM PUBLIC;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  public.user_auth_identities,
  public.security_email_outbox,
  public.vault_documents,
  public.storage_deletion_outbox
TO agree2met_app;

-- OAuth replay guard only needs SELECT, INSERT, DELETE (never UPDATE)
GRANT SELECT, INSERT, DELETE ON TABLE
  public.oauth_consumed_transactions
TO agree2met_app;

-- Confirm read-only visibility of migration history for startup preflight checks
GRANT SELECT ON TABLE public._prisma_migrations TO agree2met_app;
