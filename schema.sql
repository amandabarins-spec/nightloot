-- Run this once against the PostgreSQL database configured in DATABASE_URL.
CREATE TABLE IF NOT EXISTS visitors (
  user_id VARCHAR(64) PRIMARY KEY,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS offerwall_transactions (
  trans_id VARCHAR(160) PRIMARY KEY,
  user_id VARCHAR(64) NOT NULL REFERENCES visitors(user_id),
  reward NUMERIC(20, 8) NOT NULL,
  payout_usd NUMERIC(12, 6) NOT NULL,
  offer_name VARCHAR(250),
  offer_type VARCHAR(40),
  status VARCHAR(16) NOT NULL CHECK (status IN ('approved', 'reversed')),
  code_hash CHAR(64) UNIQUE,
  code_ciphertext TEXT,
  code_iv VARCHAR(64),
  code_tag VARCHAR(64),
  code_expires_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  reversed_at TIMESTAMPTZ,
  CONSTRAINT code_fields_consistent CHECK (
    (code_hash IS NULL AND code_ciphertext IS NULL AND code_iv IS NULL AND code_tag IS NULL AND code_expires_at IS NULL)
    OR
    (code_hash IS NOT NULL AND code_ciphertext IS NOT NULL AND code_iv IS NOT NULL AND code_tag IS NOT NULL AND code_expires_at IS NOT NULL)
  )
);

CREATE INDEX IF NOT EXISTS offerwall_transactions_user_created_idx
  ON offerwall_transactions(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS offerwall_transactions_expiry_idx
  ON offerwall_transactions(code_expires_at)
  WHERE status = 'approved' AND code_expires_at IS NOT NULL;
