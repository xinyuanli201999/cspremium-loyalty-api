ALTER TABLE customer_vouchers ADD CONSTRAINT one_customer_per_voucher UNIQUE (voucher_id);

-- Keep the reservation even if a customer or purchase is later deleted.
ALTER TABLE vouchers ADD COLUMN issued_at timestamptz;
UPDATE vouchers v SET issued_at = c.issued_at
FROM customer_vouchers c WHERE c.voucher_id = v.id;
