-- Disable GIN pending list buffering (fastupdate=off) on trigram search indexes so concurrent agreement/party writes do not cause search-time pending-list stalls
ALTER INDEX IF EXISTS idx_agreements_org_title_trgm SET (fastupdate = off);
ALTER INDEX IF EXISTS idx_agreements_org_ref_trgm SET (fastupdate = off);
ALTER INDEX IF EXISTS idx_agreement_parties_name_trgm SET (fastupdate = off);
ALTER INDEX IF EXISTS idx_agreement_parties_company_trgm SET (fastupdate = off);
ALTER INDEX IF EXISTS idx_agreement_parties_email_trgm SET (fastupdate = off);
