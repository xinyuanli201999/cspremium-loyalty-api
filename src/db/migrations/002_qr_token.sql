-- 002_qr_token.sql
-- Adds a cryptographically random, non-enumerable token used for public
-- membership lookups (QR code / card link), replacing the sequential
-- member_id in that role. member_id remains as a human-friendly reference
-- (shown on the card, used by admins/support), but is no longer usable to
-- look up someone else's membership.

ALTER TABLE customers
  ADD COLUMN IF NOT EXISTS qr_token TEXT UNIQUE
  DEFAULT encode(gen_random_bytes(20), 'hex');

-- Backfill safety net: if any existing rows somehow ended up without a token
-- (e.g. the DEFAULT above didn't apply because the column already existed
-- from a partial prior run), generate one now. Each row gets its own random
-- value — gen_random_bytes() is volatile, so this is evaluated per row.
UPDATE customers SET qr_token = encode(gen_random_bytes(20), 'hex') WHERE qr_token IS NULL;

ALTER TABLE customers ALTER COLUMN qr_token SET NOT NULL;

CREATE INDEX IF NOT EXISTS idx_customers_qr_token ON customers (qr_token);
