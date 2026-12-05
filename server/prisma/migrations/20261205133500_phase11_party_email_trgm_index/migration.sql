-- Phase 11 Close-Out: Add gin_trgm_ops index on agreement_parties.email so UNION trigram search avoids Seq Scan on parties
CREATE INDEX IF NOT EXISTS "idx_agreement_parties_email_trgm"
  ON "agreement_parties" USING GIN ("email" gin_trgm_ops);
