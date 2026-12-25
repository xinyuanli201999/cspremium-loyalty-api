import type { PoolClient } from "pg";
import { pool, withTransaction } from "../config/db";
import { ConflictError, NotFoundError, ValidationError } from "../utils/errors";
import { recordAudit } from "./auditService";
import { generateReference } from "../utils/helpers";

const fields = 'id, name, amount::float8, fixed_expires_at AS "fixedExpiresAt", validity_days AS "validityDays", points_cost AS "pointsCost", created_by AS "createdBy"';

export async function listVouchers() {
  return (await pool.query(`SELECT ${fields}, vouchers.issued_at IS NOT NULL AS "issued",
    (c.used_at IS NOT NULL)::int AS "usedCount",
    c.customer_id AS "customerId", c.expires_at AS "issuedExpiresAt",
    (SELECT member_id FROM customers WHERE id = c.customer_id) AS "customerMemberId",
    (c.exchange_id IS NULL AND c.used_at IS NULL AND c.expires_at > clock_timestamp()) AS "canReassign",
    (SELECT name FROM customers WHERE id = c.customer_id) AS "customerName"
    FROM vouchers
    LEFT JOIN customer_vouchers c ON c.voucher_id = vouchers.id
    ORDER BY name, id`)).rows;
}

export function updateVoucher(id: string, input: Omit<VoucherInput, "createdBy">, actor: string) {
  const expiry = input.expiryDate ? new Date(input.expiryDate + "T23:59:59.999+07:00") : null;
  if (expiry && expiry.getTime() <= Date.now()) throw new ValidationError("Expiry date is in the past");
  return withTransaction(async client => {
    const { rows } = await client.query(
      `UPDATE vouchers SET name=$2, amount=$3, validity_days=$4, fixed_expires_at=$5, points_cost=$6
       WHERE id=$1 AND issued_at IS NULL RETURNING ${fields}`,
      [id, input.name, input.amount, expiry ? null : input.validityDays, expiry, input.pointsCost ?? null]
    );
    if (!rows.length) {
      const existing = await client.query("SELECT id FROM vouchers WHERE id=$1", [id]);
      if (!existing.rowCount) throw new NotFoundError("Voucher not found");
      throw new ConflictError("Issued vouchers cannot be edited");
    }
    await recordAudit(actor, "Updated voucher", id, client);
    return rows[0];
  });
}

export function deleteVoucher(id: string, actor: string) {
  return withTransaction(async client => {
    const { rows } = await client.query("SELECT issued_at FROM vouchers WHERE id=$1 FOR UPDATE", [id]);
    if (!rows.length) throw new NotFoundError("Voucher not found");
    if (rows[0].issued_at) throw new ConflictError("Issued vouchers cannot be deleted");
    await client.query("DELETE FROM vouchers WHERE id=$1", [id]);
    await recordAudit(actor, "Deleted voucher", id, client);
  });
}

export async function createVoucher(input: VoucherInput, actor: string) {
  return (await createVouchers(input, actor, 1))[0];
}

type VoucherInput = {
  name: string; amount: number; validityDays: number; expiryDate?: string; pointsCost?: number; createdBy?: string;
};

export function createVouchers(input: VoucherInput, actor: string, quantity: number) {
  const expiry = input.expiryDate ? new Date(input.expiryDate + "T23:59:59.999+07:00") : null;
  if (expiry && expiry.getTime() <= Date.now()) throw new ValidationError("Expiry date is in the past");
  return withTransaction(async client => {
    const { rows } = await client.query(
      `INSERT INTO vouchers(name, amount, validity_days, points_cost, created_by, fixed_expires_at)
       SELECT $1,$2,$3,$4,$5,$6 FROM generate_series(1,$7::int) RETURNING ${fields}`,
      [input.name, input.amount, expiry ? null : input.validityDays, input.pointsCost, input.createdBy ?? actor, expiry, quantity]
    );
    await client.query(
      `INSERT INTO audit_logs(actor, action, target)
       SELECT $1, 'Created voucher', unnest($2::text[])`, [actor, rows.map(row => row.id)]
    );
    return rows;
  });
}

export async function wallet(customerId: string) {
  const { rows } = await pool.query(
    `SELECT c.code, v.name, v.amount::float8, c.voucher_id AS "voucherId",
            c.issued_at AS "issuedAt", c.expires_at AS "expiresAt", c.used_at AS "usedAt",
            c.purchase_id AS "purchaseId", c.exchange_id AS "exchangeId",
            c.gross_amount::float8 AS "grossAmount", p.purchase_amount::float8 AS "netAmount",
            CASE WHEN c.used_at IS NOT NULL THEN 'used'
                 WHEN c.expires_at <= now() THEN 'expired' ELSE 'active' END AS status
     FROM customer_vouchers c JOIN vouchers v ON v.id = c.voucher_id
     LEFT JOIN point_transactions p ON p.id = c.purchase_id
     WHERE c.customer_id = $1 ORDER BY c.issued_at DESC`, [customerId]
  );
  return rows;
}

export function issueVoucher(customerId: string, voucherId: string, exchange: boolean, actor: string) {
  return withTransaction(async client => {
    const customer = (await client.query(
      "SELECT status, total_points FROM customers WHERE id=$1 FOR UPDATE", [customerId]
    )).rows[0];
    if (!customer) throw new NotFoundError("Customer not found");
    if (customer.status !== "active") throw new ValidationError("Inactive customer");

    const voucher = (await client.query("SELECT * FROM vouchers WHERE id=$1 FOR UPDATE", [voucherId])).rows[0];
    if (!voucher) throw new NotFoundError("Voucher not found");
    if (voucher.issued_at) throw new ConflictError("Voucher already issued");

    if (voucher.fixed_expires_at && voucher.fixed_expires_at.getTime() <= Date.now()) {
      throw new ValidationError("Voucher has expired");
    }
    let exchangeId = null;
    if (exchange) {
      const cost = voucher.points_cost;
      if (!cost) throw new ValidationError("Voucher unavailable for points exchange");
      if (customer.total_points < cost) throw new ValidationError("Insufficient points");
      await client.query(
        `UPDATE customers SET total_points=total_points-$2, total_redeemed=total_redeemed+$2
         WHERE id=$1`, [customerId, cost]
      );
      const { rows } = await client.query(
        `INSERT INTO point_transactions(customer_id,type,points,balance_after,reason,reference,created_by)
         VALUES ($1,'redeem',$2,$3,$4,$5,$6) RETURNING id`,
        [customerId, -cost, customer.total_points - cost, "Voucher: " + voucher.name, generateReference("RDM"), actor]
      );
      exchangeId = rows[0].id;
    }
    const { rows } = await client.query(
      `INSERT INTO customer_vouchers(customer_id,voucher_id,exchange_id,expires_at)
       VALUES ($1,$2,$3,COALESCE($5::timestamptz, now()+make_interval(days => $4)))
       RETURNING code, expires_at AS "expiresAt", exchange_id AS "exchangeId"`,
      [customerId, voucherId, exchangeId, voucher.validity_days, voucher.fixed_expires_at]
    );
    await client.query("UPDATE vouchers SET issued_at=now() WHERE id=$1", [voucherId]);
    await recordAudit(actor, exchange ? "Exchanged points for voucher" : "Gifted voucher",
      customerId + " · " + voucherId, client);
    return rows[0];
  });
}

export function reassignVoucher(voucherId: string, from: string, to: string, actor: string) {
  if (from.toLowerCase() === to.toLowerCase()) throw new ValidationError("Select a different customer");
  return withTransaction(async client => {
    const customer = await client.query("SELECT status FROM customers WHERE id=$1 FOR UPDATE", [to]);
    if (!customer.rowCount) throw new NotFoundError("Customer not found");
    if (customer.rows[0].status !== "active") throw new ValidationError("Inactive customer");

    const moved = await client.query(
      `UPDATE customer_vouchers SET customer_id=$3, code=gen_random_uuid()
       WHERE voucher_id=$1 AND customer_id=$2 AND exchange_id IS NULL
         AND used_at IS NULL AND expires_at > clock_timestamp()`, [voucherId, from, to]
    );
    if (!moved.rowCount) throw new ConflictError("Voucher is no longer eligible for reassignment");
    await recordAudit(actor, "Reassigned voucher", voucherId + " from " + from + " to " + to, client);
  });
}

export async function quoteVoucher(customerId: string, codes: string[], grossAmount: number, client?: PoolClient) {
  const { rows } = await (client ?? pool).query(
    `SELECT v.amount, c.used_at FROM customer_vouchers c JOIN vouchers v ON v.id=c.voucher_id
     JOIN customers u ON u.id=c.customer_id
     WHERE c.customer_id=$1 AND c.code=ANY($2::uuid[]) AND u.status='active'
       AND (c.used_at IS NOT NULL OR c.expires_at > clock_timestamp())
     ${client ? "FOR UPDATE OF c" : ""}`, [customerId, codes]
  );
  if (!codes.length || rows.length !== codes.length) throw new ConflictError("Voucher unavailable for this customer");
  if (rows.some(row => row.used_at)) throw new ConflictError("Voucher already used");
  const cents = Math.round(grossAmount * 100);
  const discount = rows.reduce((sum, row) => Math.min(cents, sum + Math.round(Number(row.amount) * 100)), 0);
  const net = cents - discount;
  return { grossAmount, discount: discount / 100, netAmount: net / 100, points: Math.floor(net / 100) };
}
