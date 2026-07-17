-- 003_rename_tiers.sql
-- Renames the customer_tier enum labels: Silver -> Standard, Platinum -> VIP.
-- Gold is unchanged. ALTER TYPE ... RENAME VALUE updates the label in place —
-- every existing customer row currently set to 'Silver' or 'Platinum' reads
-- as 'Standard'/'VIP' immediately, with no data backfill required.

ALTER TYPE customer_tier RENAME VALUE 'Silver' TO 'Standard';
ALTER TYPE customer_tier RENAME VALUE 'Platinum' TO 'VIP';
