import type { PoolClient } from "pg";
import { pool, withTransaction } from "../config/db";
import { ConflictError, NotFoundError, ValidationError } from "../utils/errors";
import { recordAudit } from "./auditService";
import { generateReference } from "../utils/helpers";

const fields = 'id, name, amount::float8, validity_days AS "validityDays", points_cost AS "pointsCost", created_by AS "createdBy"';

export async function listVouchers() {
  return (await pool.query(`SELECT ${fields}, vouchers.issued_at IS NOT NULL AS "issued",
    (c.used_at IS NOT NULL)::int AS "usedCount"
    FROM vouchers
    LEFT JOIN customer_vouchers c ON c.voucher_id = vouchers.id
    ORDER BY name, id`)).rows;
}

export function createVoucher(input: {
  name: string; amount: number; validityDays: number; pointsCost?: number; createdBy?: string;
}, actor: string) {
  return withTransaction(async client => {
    const { rows } = await client.query(
      `INSERT INTO vouchers(name, amount, validity_days, points_cost, created_by)
       VALUES ($1,$2,$3,$4,$5) RETURNING ${fields}`,
      [input.name, input.amount, input.validityDays, input.pointsCost, input.createdBy ?? actor]
    );
    await recordAudit(actor, "Created voucher", rows[0].id, client);
    return rows[0];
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
       VALUES ($1,$2,$3,now()+make_interval(days => $4))
       RETURNING code, expires_at AS "expiresAt", exchange_id AS "exchangeId"`,
      [customerId, voucherId, exchangeId, voucher.validity_days]
    );
    await client.query("UPDATE vouchers SET issued_at=now() WHERE id=$1", [voucherId]);
    await recordAudit(actor, exchange ? "Exchanged points for voucher" : "Gifted voucher",
      customerId + " · " + voucherId, client);
    return rows[0];
  });
}

export async function quoteVoucher(customerId: string, code: string, grossAmount: number, client?: PoolClient) {
  const { rows } = await (client ?? pool).query(
    `SELECT v.amount, c.used_at FROM customer_vouchers c JOIN vouchers v ON v.id=c.voucher_id
     JOIN customers u ON u.id=c.customer_id
     WHERE c.customer_id=$1 AND c.code=$2 AND u.status='active'
       AND (c.used_at IS NOT NULL OR c.expires_at > clock_timestamp())
     ${client ? "FOR UPDATE OF c" : ""}`, [customerId, code]
  );
  if (!rows.length) throw new ConflictError("Voucher unavailable for this customer");
  if (rows[0].used_at) throw new ConflictError("Voucher already used");
  const cents = Math.round(grossAmount * 100);
  const discount = Math.min(cents, Math.round(Number(rows[0].amount) * 100));
  const net = cents - discount;
  return { grossAmount, discount: discount / 100, netAmount: net / 100, points: Math.floor(net / 100) };
}
