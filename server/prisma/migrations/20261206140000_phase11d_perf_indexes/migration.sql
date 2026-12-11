-- Phase 11D.3 Performance Indexes: partial covering indexes for active agreement counts, completed analytics, and signed party turnaround
CREATE INDEX IF NOT EXISTS "idx_agreements_org_active_created"
  ON "agreements" ("organization_id", "created_at" DESC)
  WHERE "deleted_at" IS NULL AND "is_archived" = false;

CREATE INDEX IF NOT EXISTS "idx_agreements_org_completed"
  ON "agreements" ("organization_id", "completed_at")
  WHERE "is_archived" = false AND "status" = 'COMPLETED' AND "completed_at" IS NOT NULL;

CREATE INDEX IF NOT EXISTS "idx_agreement_parties_signed"
  ON "agreement_parties" ("agreement_id", "signed_at")
  WHERE "status" = 'SIGNED' AND "signed_at" IS NOT NULL;
