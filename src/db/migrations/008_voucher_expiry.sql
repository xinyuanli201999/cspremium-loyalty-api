ALTER TABLE vouchers
  ADD COLUMN fixed_expires_at timestamptz,
  ALTER COLUMN validity_days DROP NOT NULL,
  ADD CONSTRAINT voucher_validity CHECK (num_nonnulls(validity_days, fixed_expires_at) = 1);
