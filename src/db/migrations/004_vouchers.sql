CREATE TABLE vouchers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  amount numeric(12,2) NOT NULL CHECK (amount > 0),
  validity_days integer NOT NULL CHECK (validity_days > 0),
  points_cost integer CHECK (points_cost > 0)
);

-- An issued voucher doubles as its single-use redemption receipt.
CREATE TABLE customer_vouchers (
  code uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid NOT NULL REFERENCES customers ON DELETE CASCADE,
  voucher_id uuid NOT NULL REFERENCES vouchers,
  issued_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  exchange_id uuid UNIQUE REFERENCES point_transactions ON DELETE CASCADE,
  purchase_id uuid UNIQUE REFERENCES point_transactions ON DELETE CASCADE,
  gross_amount numeric(12,2),
  used_at timestamptz,
  CHECK ((purchase_id IS NULL AND used_at IS NULL AND gross_amount IS NULL)
      OR (purchase_id IS NOT NULL AND used_at IS NOT NULL AND gross_amount IS NOT NULL AND gross_amount > 0))
);
CREATE INDEX customer_vouchers_wallet ON customer_vouchers(customer_id, issued_at DESC);
