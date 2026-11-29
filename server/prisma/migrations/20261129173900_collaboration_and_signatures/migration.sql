-- DropIndex
DROP INDEX "idx_parties_company_trgm";

-- DropIndex
DROP INDEX "idx_parties_name_trgm";

-- DropIndex
DROP INDEX "idx_agreements_ref_trgm";

-- DropIndex
DROP INDEX "idx_agreements_title_trgm";

-- CreateTable
CREATE TABLE "signature_requests" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "agreement_id" UUID NOT NULL,
    "agreement_party_id" UUID NOT NULL,
    "agreement_version_id" UUID NOT NULL,
    "role" VARCHAR(50) NOT NULL DEFAULT 'SIGNER',
    "signing_sequence" INTEGER NOT NULL DEFAULT 1,
    "status" VARCHAR(50) NOT NULL DEFAULT 'PENDING',
    "invitation_token_hash" VARCHAR(64) NOT NULL,
    "access_code_hash" VARCHAR(255),
    "access_code_attempts" INTEGER NOT NULL DEFAULT 0,
    "token_expires_at" TIMESTAMPTZ NOT NULL,
    "sent_at" TIMESTAMPTZ,
    "first_viewed_at" TIMESTAMPTZ,
    "consented_at" TIMESTAMPTZ,
    "signed_at" TIMESTAMPTZ,
    "declined_at" TIMESTAMPTZ,
    "decline_reason" TEXT,
    "last_resent_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "signature_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "signatures" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "signature_request_id" UUID NOT NULL,
    "agreement_id" UUID NOT NULL,
    "agreement_version_id" UUID NOT NULL,
    "signature_type" VARCHAR(50) NOT NULL,
    "typed_name" VARCHAR(255),
    "font_id" VARCHAR(50),
    "storage_key" VARCHAR(500),
    "image_sha256" VARCHAR(64),
    "document_sha256" VARCHAR(64) NOT NULL,
    "consent_text_version" VARCHAR(20) NOT NULL DEFAULT 'v1',
    "consent_text_sha256" VARCHAR(64) NOT NULL,
    "consented_at" TIMESTAMPTZ NOT NULL,
    "signed_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ip_address" VARCHAR(45),
    "user_agent" TEXT,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "signatures_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "review_responses" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "signature_request_id" UUID NOT NULL,
    "agreement_id" UUID NOT NULL,
    "decision" VARCHAR(50) NOT NULL,
    "comment" TEXT,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "review_responses_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "signature_requests_invitation_token_hash_key" ON "signature_requests"("invitation_token_hash");

-- CreateIndex
CREATE INDEX "idx_sig_req_org" ON "signature_requests"("organization_id");

-- CreateIndex
CREATE INDEX "idx_sig_req_agreement_status" ON "signature_requests"("agreement_id", "status");

-- CreateIndex
CREATE INDEX "idx_sig_req_party" ON "signature_requests"("agreement_party_id");

-- CreateIndex
CREATE INDEX "idx_sig_req_expires" ON "signature_requests"("token_expires_at");

-- CreateIndex
CREATE UNIQUE INDEX "signatures_signature_request_id_key" ON "signatures"("signature_request_id");

-- CreateIndex
CREATE INDEX "idx_signatures_agreement" ON "signatures"("agreement_id");

-- CreateIndex
CREATE UNIQUE INDEX "review_responses_signature_request_id_key" ON "review_responses"("signature_request_id");

-- CreateIndex
CREATE INDEX "idx_review_responses_agreement" ON "review_responses"("agreement_id");

-- AddForeignKey
ALTER TABLE "signature_requests" ADD CONSTRAINT "signature_requests_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "signature_requests" ADD CONSTRAINT "signature_requests_agreement_id_fkey" FOREIGN KEY ("agreement_id") REFERENCES "agreements"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "signature_requests" ADD CONSTRAINT "signature_requests_agreement_party_id_fkey" FOREIGN KEY ("agreement_party_id") REFERENCES "agreement_parties"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "signature_requests" ADD CONSTRAINT "signature_requests_agreement_version_id_fkey" FOREIGN KEY ("agreement_version_id") REFERENCES "agreement_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "signatures" ADD CONSTRAINT "signatures_signature_request_id_fkey" FOREIGN KEY ("signature_request_id") REFERENCES "signature_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "signatures" ADD CONSTRAINT "signatures_agreement_id_fkey" FOREIGN KEY ("agreement_id") REFERENCES "agreements"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "signatures" ADD CONSTRAINT "signatures_agreement_version_id_fkey" FOREIGN KEY ("agreement_version_id") REFERENCES "agreement_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "review_responses" ADD CONSTRAINT "review_responses_signature_request_id_fkey" FOREIGN KEY ("signature_request_id") REFERENCES "signature_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "review_responses" ADD CONSTRAINT "review_responses_agreement_id_fkey" FOREIGN KEY ("agreement_id") REFERENCES "agreements"("id") ON DELETE CASCADE ON UPDATE CASCADE;
