import { pool } from "../config/db";
import { toTransactionDTO, type PointTransactionRow, type Paginated, type PointTransactionDTO } from "../types";
import type { ListTransactionsQuery } from "../validators";
import { toCsv } from "../utils/helpers";

export async function getTransactionsForCustomer(
  customerId: string
): Promise<PointTransactionDTO[]> {
  const result = await pool.query<PointTransactionRow>(
    `SELECT * FROM point_transactions WHERE customer_id = $1 ORDER BY created_at DESC`,
    [customerId]
  );
  return result.rows.map(toTransactionDTO);
}

interface TransactionWithCustomer extends PointTransactionDTO {
  customerName: string;
  memberId: string;
}

export async function listTransactions(
  q: ListTransactionsQuery
): Promise<Paginated<TransactionWithCustomer>> {
  const conditions: string[] = [];
  const params: unknown[] = [];

  if (q.customerId) {
    params.push(q.customerId);
    conditions.push(`pt.customer_id = $${params.length}`);
  }
  if (q.type && q.type !== "all") {
    params.push(q.type);
    conditions.push(`pt.type = $${params.length}`);
  }
  if (q.q) {
    params.push(`%${q.q.toLowerCase()}%`);
    conditions.push(
      `(lower(c.name) LIKE $${params.length} OR lower(pt.reference) LIKE $${params.length} OR lower(pt.reason) LIKE $${params.length})`
    );
  }

  const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";

  const countResult = await pool.query<{ count: string }>(
    `SELECT COUNT(*)::text AS count
     FROM point_transactions pt
     JOIN customers c ON c.id = pt.customer_id
     ${where}`,
    params
  );
  const total = Number(countResult.rows[0].count);

  const offset = (q.page - 1) * q.pageSize;
  params.push(q.pageSize, offset);

  const result = await pool.query<PointTransactionRow & { customer_name: string; member_id: string }>(
    `SELECT pt.*, c.name AS customer_name, c.member_id
     FROM point_transactions pt
     JOIN customers c ON c.id = pt.customer_id
     ${where}
     ORDER BY pt.created_at DESC
     LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params
  );

  const items = result.rows.map((row) => ({
    ...toTransactionDTO(row),
    customerName: row.customer_name,
    memberId: row.member_id,
  }));

  return {
    items,
    page: q.page,
    pageSize: q.pageSize,
    total,
    totalPages: Math.max(1, Math.ceil(total / q.pageSize)),
  };
}

export async function exportTransactionsCsv(q: ListTransactionsQuery): Promise<string> {
  const { items } = await listTransactions({ ...q, page: 1, pageSize: 10000 });
  const headers = [
    "Date",
    "Customer",
    "Member ID",
    "Type",
    "Points",
    "Balance",
    "Reason",
    "Reference",
    "Created By",
  ];
  const rows = items.map((t) => [
    t.createdAt.toISOString(),
    t.customerName,
    t.memberId,
    t.type,
    String(t.points),
    String(t.balanceAfter),
    t.reason,
    t.reference,
    t.createdBy,
  ]);
  return toCsv(headers, rows);
}
