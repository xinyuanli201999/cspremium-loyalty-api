import type { PoolClient } from "pg";
import { pool } from "../config/db";
import { ConflictError, ForbiddenError, NotFoundError } from "../utils/errors";
import { formatMemberId, normalizePhone, toCsv } from "../utils/helpers";
import {
  toCustomerDTO,
  type CustomerRow,
  type Paginated,
  type CustomerDTO,
} from "../types";
import type { ListCustomersQuery, RegisterCustomerInput, UpdateCustomerInput } from "../validators";
import { recordAudit } from "./auditService";

async function nextMemberId(client: PoolClient): Promise<string> {
  const result = await client.query<{ nextval: string }>(
    "SELECT nextval('member_id_seq')"
  );
  return formatMemberId(Number(result.rows[0].nextval));
}

export async function registerCustomer(
  input: RegisterCustomerInput,
  actor = "Customer self-registration"
): Promise<CustomerDTO> {
  const phone = normalizePhone(input.phone);

  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const existing = await client.query<CustomerRow>(
      "SELECT * FROM customers WHERE phone = $1",
      [phone]
    );
    if (existing.rows.length > 0) {
      throw new ConflictError("This phone number is already registered.");
    }

    const memberId = await nextMemberId(client);

    const inserted = await client.query<CustomerRow>(
      `INSERT INTO customers (member_id, name, phone, email)
       VALUES ($1, $2, $3, $4)
       RETURNING *`,
      [memberId, input.name.trim(), phone, input.email || null]
    );

    await recordAudit(actor, "Created customer", `${memberId} · ${input.name.trim()}`, client);

    await client.query("COMMIT");
    return toCustomerDTO(inserted.rows[0]);
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function findCustomerByPhone(phone: string): Promise<CustomerDTO> {
  const normalized = normalizePhone(phone);
  const result = await pool.query<CustomerRow>(
    "SELECT * FROM customers WHERE phone = $1",
    [normalized]
  );
  if (result.rows.length === 0) {
    throw new NotFoundError("We couldn't find a membership with that phone number.");
  }
  if (result.rows[0].status === "inactive") {
    throw new ForbiddenError(
      "This membership is currently inactive. Please contact our team for help."
    );
  }
  return toCustomerDTO(result.rows[0]);
}

export async function findCustomerByToken(token: string): Promise<CustomerDTO> {
  const result = await pool.query<CustomerRow>(
    "SELECT * FROM customers WHERE qr_token = $1",
    [token]
  );
  if (result.rows.length === 0) {
    throw new NotFoundError("Membership not found.");
  }
  if (result.rows[0].status === "inactive") {
    throw new ForbiddenError(
      "This membership is currently inactive. Please contact our team for help."
    );
  }
  return toCustomerDTO(result.rows[0]);
}

export async function regenerateQrToken(id: string, actor: string): Promise<CustomerDTO> {
  const result = await pool.query<CustomerRow>(
    `UPDATE customers SET qr_token = encode(gen_random_bytes(20), 'hex') WHERE id = $1 RETURNING *`,
    [id]
  );
  if (result.rows.length === 0) {
    throw new NotFoundError("Customer not found.");
  }
  const customer = result.rows[0];
  await recordAudit(
    actor,
    "Regenerated QR token",
    `${customer.member_id} · ${customer.name} — old card/QR is now invalid`
  );
  return toCustomerDTO(customer);
}

export async function getCustomerById(id: string): Promise<CustomerDTO> {
  const result = await pool.query<CustomerRow>(
    "SELECT * FROM customers WHERE id = $1",
    [id]
  );
  if (result.rows.length === 0) {
    throw new NotFoundError("Customer not found.");
  }
  return toCustomerDTO(result.rows[0]);
}

const SORT_COLUMN: Record<ListCustomersQuery["sortBy"], string> = {
  name: "name",
  createdAt: "created_at",
  totalPoints: "total_points",
};

export async function listCustomers(
  q: ListCustomersQuery
): Promise<Paginated<CustomerDTO>> {
  const conditions: string[] = [];
  const params: unknown[] = [];

  if (q.q) {
    params.push(`%${q.q.toLowerCase()}%`);
    conditions.push(
      `(lower(name) LIKE $${params.length} OR phone LIKE $${params.length} OR lower(member_id) LIKE $${params.length})`
    );
  }
  if (q.status && q.status !== "all") {
    params.push(q.status);
    conditions.push(`status = $${params.length}`);
  }

  const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
  const sortCol = SORT_COLUMN[q.sortBy];
  const sortDir = q.sortDir === "asc" ? "ASC" : "DESC";

  const countResult = await pool.query<{ count: string }>(
    `SELECT COUNT(*)::text AS count FROM customers ${where}`,
    params
  );
  const total = Number(countResult.rows[0].count);

  const offset = (q.page - 1) * q.pageSize;
  params.push(q.pageSize, offset);

  const result = await pool.query<CustomerRow>(
    `SELECT * FROM customers ${where}
     ORDER BY ${sortCol} ${sortDir}
     LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params
  );

  return {
    items: result.rows.map(toCustomerDTO),
    page: q.page,
    pageSize: q.pageSize,
    total,
    totalPages: Math.max(1, Math.ceil(total / q.pageSize)),
  };
}

export async function exportCustomersCsv(
  q: Pick<ListCustomersQuery, "q" | "status">
): Promise<string> {
  const conditions: string[] = [];
  const params: unknown[] = [];

  if (q.q) {
    params.push(`%${q.q.toLowerCase()}%`);
    conditions.push(
      `(lower(name) LIKE $${params.length} OR phone LIKE $${params.length} OR lower(member_id) LIKE $${params.length})`
    );
  }
  if (q.status && q.status !== "all") {
    params.push(q.status);
    conditions.push(`status = $${params.length}`);
  }

  const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";

  const result = await pool.query<CustomerRow>(
    `SELECT * FROM customers ${where} ORDER BY created_at DESC`,
    params
  );

  const headers = [
    "Member ID",
    "Name",
    "Phone",
    "Email",
    "Tier",
    "Status",
    "Total Points",
    "Total Earned",
    "Total Redeemed",
    "Joined",
  ];
  const rows = result.rows.map((r) => [
    r.member_id,
    r.name,
    r.phone,
    r.email ?? "",
    r.tier,
    r.status,
    String(r.total_points),
    String(r.total_earned),
    String(r.total_redeemed),
    new Date(r.created_at).toISOString(),
  ]);

  return toCsv(headers, rows);
}

export async function updateCustomer(
  id: string,
  input: UpdateCustomerInput,
  actor: string
): Promise<CustomerDTO> {
  const current = await getCustomerById(id);

  const fields: string[] = [];
  const params: unknown[] = [];

  if (input.name !== undefined) {
    params.push(input.name.trim());
    fields.push(`name = $${params.length}`);
  }
  if (input.phone !== undefined) {
    params.push(normalizePhone(input.phone));
    fields.push(`phone = $${params.length}`);
  }
  if (input.email !== undefined) {
    params.push(input.email || null);
    fields.push(`email = $${params.length}`);
  }
  if (input.status !== undefined) {
    params.push(input.status);
    fields.push(`status = $${params.length}`);
  }
  if (input.tier !== undefined) {
    params.push(input.tier);
    fields.push(`tier = $${params.length}`);
  }

  if (fields.length === 0) {
    return current;
  }

  params.push(id);
  const result = await pool.query<CustomerRow>(
    `UPDATE customers SET ${fields.join(", ")} WHERE id = $${params.length} RETURNING *`,
    params
  ).catch((err) => {
    if (err.code === "23505" && err.constraint === "customers_phone_key") {
      throw new ConflictError("This phone number is already registered.");
    }
    throw err;
  });

  await recordAudit(actor, "Updated customer", `${current.memberId} · ${current.name}`);

  return toCustomerDTO(result.rows[0]);
}

export async function deactivateCustomer(id: string, actor: string): Promise<CustomerDTO> {
  return updateCustomer(id, { status: "inactive" }, actor);
}

export async function reactivateCustomer(id: string, actor: string): Promise<CustomerDTO> {
  return updateCustomer(id, { status: "active" }, actor);
}

/**
 * Permanently removes a customer. Only allowed when they have zero point
 * transactions — anyone with real activity has an immutable ledger that a
 * hard delete would cascade-destroy, so they must be deactivated instead.
 * This is for cleaning up test accounts / accidental duplicate signups that
 * never actually transacted.
 */
export async function deleteCustomer(id: string, actor: string): Promise<void> {
  const customer = await getCustomerById(id);

  const txnCount = await pool.query<{ count: string }>(
    "SELECT COUNT(*)::text AS count FROM point_transactions WHERE customer_id = $1",
    [id]
  );

  if (Number(txnCount.rows[0].count) > 0) {
    throw new ConflictError(
      `${customer.name} has transaction history and can't be deleted. Deactivate the customer instead to preserve the ledger.`
    );
  }

  await pool.query("DELETE FROM customers WHERE id = $1", [id]);
  await recordAudit(actor, "Deleted customer", `${customer.memberId} · ${customer.name} · ${customer.phone}`);
}
