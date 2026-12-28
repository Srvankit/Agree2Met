-- Additive migration enforcing server-side atomic one-time consumption of OAuth state/nonce transactions.
-- Prevents callback replay even if a signed oauth_tx cookie is captured and replayed across restarts.

CREATE TABLE "oauth_consumed_transactions" (
    "tx_id" UUID NOT NULL,
    "expires_at" TIMESTAMPTZ NOT NULL,
    "consumed_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "oauth_consumed_transactions_pkey" PRIMARY KEY ("tx_id")
);

CREATE INDEX "idx_oauth_consumed_tx_expires_at"
    ON "oauth_consumed_transactions"("expires_at");
