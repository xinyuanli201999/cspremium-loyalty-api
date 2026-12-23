import { quoteVoucher } from "./voucherService";
import { pool } from "../config/db";
import { ForbiddenError, NotFoundError, ValidationError } from "../utils/errors";
import { generateReference, tierForPoints } from "../utils/helpers";
import {
  toCustomerDTO,
  toTransactionDTO,
  type CustomerRow,
  type PointTransactionRow,
  type CustomerDTO,
  type PointTransactionDTO,
} from "../types";
import type { AddPointsInput, RedeemPointsInput } from "../validators";
import { recordAudit } from "./auditService";

export async function addPoints(
  input: AddPointsInput & { date?: string }, // Add date to the input type
  actor: string
): Promise<{ customer: CustomerDTO; transaction: PointTransactionDTO; voucher?: Awaited<ReturnType<typeof quoteVoucher>> }> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const customerResult = await client.query<CustomerRow>(
      "SELECT * FROM customers WHERE id = $1 FOR UPDATE",
      [input.customerId]
    );
    if (customerResult.rows.length === 0) {
      throw new NotFoundError("Customer not found.");
    }
    const customer = customerResult.rows[0];

    if (customer.status === "inactive") {
      throw new ForbiddenError(
        `Cannot add points — ${customer.name} is currently inactive. Reactivate the customer first.`
      );
    }

    const voucher = input.voucherCodes !== undefined
      ? await quoteVoucher(customer.id, input.voucherCodes, input.purchaseAmount, client)
      : undefined;
    const points = voucher?.points ?? input.points;
    if (points === undefined) throw new ValidationError("Missing points");
    const newBalance = customer.total_points + points;
    const newEarned = customer.total_earned + points;
    const newTier = tierForPoints(newEarned);
    const reference = input.reference?.trim() || generateReference("INV");

    const updatedCustomer = await client.query<CustomerRow>(
      `UPDATE customers
       SET total_points = $1, total_earned = $2, tier = $3
       WHERE id = $4
       RETURNING *`,
      [newBalance, newEarned, newTier, customer.id]
    );

    // Use the provided date or default to current timestamp
    const transactionDate = input.date ? new Date(input.date) : new Date();

    const txnResult = await client.query<PointTransactionRow>(
      `INSERT INTO point_transactions
        (customer_id, type, points, balance_after, reason, reference, purchase_amount, notes, created_by, created_at)
       VALUES ($1, 'earn', $2, $3, $4, $5, $6, $7, $8, $9)
       RETURNING *`,
      [
        customer.id,
        points,
        newBalance,
        input.reason.trim(),
        reference,
        voucher?.netAmount ?? input.purchaseAmount ?? null,
        input.notes?.trim() || null,
        actor,
        transactionDate, // Add the date here
      ]
    );

    if (voucher && input.voucherCodes) {
      const consumed = await client.query(
        `UPDATE customer_vouchers SET used_at=clock_timestamp(), purchase_id=$1, gross_amount=$2
         WHERE code=ANY($3::uuid[]) AND customer_id=$4 AND used_at IS NULL AND expires_at > clock_timestamp()`,
        [txnResult.rows[0].id, voucher.grossAmount, input.voucherCodes, customer.id]
      );
      if (consumed.rowCount !== input.voucherCodes.length) throw new ValidationError("Voucher unavailable or expired");
    }

    await recordAudit(
      actor,
      `Added ${points} points` + (voucher ? ` with $${voucher.discount} voucher discount` : ""),
      `${customer.member_id} · ${customer.name}`,
      client
    );

    await client.query("COMMIT");

    return {
      voucher,
      customer: toCustomerDTO(updatedCustomer.rows[0]),
      transaction: toTransactionDTO(txnResult.rows[0]),
    };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function redeemPoints(
  input: RedeemPointsInput,
  actor: string
): Promise<{ customer: CustomerDTO; transaction: PointTransactionDTO }> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const customerResult = await client.query<CustomerRow>(
      "SELECT * FROM customers WHERE id = $1 FOR UPDATE",
      [input.customerId]
    );
    if (customerResult.rows.length === 0) {
      throw new NotFoundError("Customer not found.");
    }
    const customer = customerResult.rows[0];

    if (customer.status === "inactive") {
      throw new ForbiddenError(
        `Cannot redeem points — ${customer.name} is currently inactive. Reactivate the customer first.`
      );
    }

    if (input.points > customer.total_points) {
      throw new ValidationError(
        `Cannot redeem more than the available balance (${customer.total_points} pts).`
      );
    }

    let rewardName = "Custom redemption";
    if (input.rewardId) {
      const rewardResult = await client.query<{ name: string; status: string }>(
        "SELECT name, status FROM rewards WHERE id = $1",
        [input.rewardId]
      );
      if (rewardResult.rows.length === 0) {
        throw new NotFoundError("Reward not found.");
      }
      rewardName = rewardResult.rows[0].name;
    }

    const newBalance = customer.total_points - input.points;
    const newRedeemed = customer.total_redeemed + input.points;
    const reference = generateReference("RDM");

    const updatedCustomer = await client.query<CustomerRow>(
      `UPDATE customers
       SET total_points = $1, total_redeemed = $2
       WHERE id = $3
       RETURNING *`,
      [newBalance, newRedeemed, customer.id]
    );

    const txnResult = await client.query<PointTransactionRow>(
      `INSERT INTO point_transactions
        (customer_id, type, points, balance_after, reason, reference, notes, created_by)
       VALUES ($1, 'redeem', $2, $3, $4, $5, $6, $7)
       RETURNING *`,
      [
        customer.id,
        -input.points,
        newBalance,
        `Redeemed: ${rewardName}`,
        reference,
        input.notes?.trim() || null,
        actor,
      ]
    );

    await client.query(
      `INSERT INTO redemptions (customer_id, reward_id, point_transaction_id, points_used, status, notes)
       VALUES ($1, $2, $3, $4, 'completed', $5)`,
      [customer.id, input.rewardId ?? null, txnResult.rows[0].id, input.points, input.notes?.trim() || null]
    );

    await recordAudit(
      actor,
      `Redeemed ${input.points} points`,
      `${customer.member_id} · ${customer.name}`,
      client
    );

    await client.query("COMMIT");

    return {
      customer: toCustomerDTO(updatedCustomer.rows[0]),
      transaction: toTransactionDTO(txnResult.rows[0]),
    };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}
