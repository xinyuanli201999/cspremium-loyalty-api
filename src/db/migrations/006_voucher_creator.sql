ALTER TABLE vouchers ADD COLUMN created_by text;

UPDATE vouchers v SET created_by = a.actor
FROM audit_logs a
WHERE a.action = 'Created voucher' AND a.target = v.id::text;
