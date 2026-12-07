-- Covering partial indexes to enable Index-Only Scans on dashboard stats, analytics overview, and unread notification counts
CREATE INDEX IF NOT EXISTS idx_agreements_org_stats_cover
  ON agreements (organization_id, is_archived, status, expiration_date, created_at, completed_at)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_agreements_org_analytics_cover
  ON agreements (organization_id, created_at, completed_at, status, category_id, id)
  WHERE deleted_at IS NULL AND is_archived = false;

CREATE INDEX IF NOT EXISTS idx_agreement_parties_signed_cover
  ON agreement_parties (agreement_id, signed_at)
  WHERE status = 'SIGNED' AND signed_at IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_notifications_unread_cover
  ON notifications (organization_id, user_id)
  WHERE archived_at IS NULL AND is_read = false;

CREATE INDEX IF NOT EXISTS idx_reminders_agreement_party_id
  ON reminders (agreement_party_id);
