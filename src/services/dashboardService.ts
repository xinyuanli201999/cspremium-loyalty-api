import { pool } from "../config/db";
import { toCustomerDTO, toTransactionDTO, type CustomerRow, type PointTransactionRow } from "../types";

export interface DashboardStats {
  totalMembers: number;
  totalPointsIssued: number;
  totalRedeemed: number;
  totalActivePoints: number;
}

export interface MonthlyPointsPoint {
  month: string;
  added: number;
  redeemed: number;
}

export interface MonthlyMembersPoint {
  month: string;
  members: number;
}

export async function getDashboardStats(): Promise<DashboardStats> {
  const result = await pool.query<{
    total_members: string;
    total_points_issued: string;
    total_redeemed: string;
    total_active_points: string;
  }>(`
    SELECT
      COUNT(*)::text AS total_members,
      COALESCE(SUM(total_earned), 0)::text AS total_points_issued,
      COALESCE(SUM(total_redeemed), 0)::text AS total_redeemed,
      COALESCE(SUM(total_points), 0)::text AS total_active_points
    FROM customers
  `);
  const row = result.rows[0];
  return {
    totalMembers: Number(row.total_members),
    totalPointsIssued: Number(row.total_points_issued),
    totalRedeemed: Number(row.total_redeemed),
    totalActivePoints: Number(row.total_active_points),
  };
}

export async function getMonthlyPoints(months = 6): Promise<MonthlyPointsPoint[]> {
  const result = await pool.query<{ month: string; added: string; redeemed: string }>(
    `
    WITH months AS (
      SELECT date_trunc('month', now()) - (interval '1 month' * gs) AS month_start
      FROM generate_series(0, $1 - 1) AS gs
    )
    SELECT
      to_char(m.month_start, 'Mon') AS month,
      COALESCE(SUM(CASE WHEN pt.type = 'earn' THEN pt.points ELSE 0 END), 0)::text AS added,
      COALESCE(SUM(CASE WHEN pt.type = 'redeem' THEN -pt.points ELSE 0 END), 0)::text AS redeemed
    FROM months m
    LEFT JOIN point_transactions pt
      ON date_trunc('month', pt.created_at) = m.month_start
    GROUP BY m.month_start
    ORDER BY m.month_start ASC
    `,
    [months]
  );
  return result.rows.map((r) => ({
    month: r.month,
    added: Number(r.added),
    redeemed: Number(r.redeemed),
  }));
}

export async function getMonthlyNewMembers(months = 6): Promise<MonthlyMembersPoint[]> {
  const result = await pool.query<{ month: string; members: string }>(
    `
    WITH months AS (
      SELECT date_trunc('month', now()) - (interval '1 month' * gs) AS month_start
      FROM generate_series(0, $1 - 1) AS gs
    )
    SELECT
      to_char(m.month_start, 'Mon') AS month,
      COALESCE(COUNT(c.id), 0)::text AS members
    FROM months m
    LEFT JOIN customers c
      ON date_trunc('month', c.created_at) = m.month_start
    GROUP BY m.month_start
    ORDER BY m.month_start ASC
    `,
    [months]
  );
  return result.rows.map((r) => ({ month: r.month, members: Number(r.members) }));
}

export async function getRecentTransactions(limit = 6) {
  const result = await pool.query<PointTransactionRow & { customer_name: string; member_id: string }>(
    `SELECT pt.*, c.name AS customer_name, c.member_id
     FROM point_transactions pt
     JOIN customers c ON c.id = pt.customer_id
     ORDER BY pt.created_at DESC
     LIMIT $1`,
    [limit]
  );
  return result.rows.map((row) => ({
    ...toTransactionDTO(row),
    customerName: row.customer_name,
    memberId: row.member_id,
  }));
}

export async function getRecentMembers(limit = 5) {
  const result = await pool.query<CustomerRow>(
    `SELECT * FROM customers ORDER BY created_at DESC LIMIT $1`,
    [limit]
  );
  return result.rows.map(toCustomerDTO);
}
