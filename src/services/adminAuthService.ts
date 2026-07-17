import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { pool } from "../config/db";
import { env } from "../config/env";
import { ConflictError, ForbiddenError, NotFoundError, UnauthorizedError } from "../utils/errors";
import type { AdminRow, AuthedRequestUser } from "../types";
import type { AdminLoginInput, AdminRegisterInput } from "../validators";
import { recordAudit } from "./auditService";

const SALT_ROUNDS = 10;

function signToken(user: AuthedRequestUser): string {
  return jwt.sign(user, env.jwtSecret, { expiresIn: env.jwtExpiresIn as jwt.SignOptions["expiresIn"] });
}

export async function registerAdmin(input: AdminRegisterInput) {
  const existing = await pool.query<AdminRow>("SELECT id FROM admins WHERE email = $1", [
    input.email.toLowerCase(),
  ]);
  if (existing.rows.length > 0) {
    throw new ConflictError("An admin account with this email already exists.");
  }

  const hashed = await bcrypt.hash(input.password, SALT_ROUNDS);
  const result = await pool.query<AdminRow>(
    `INSERT INTO admins (name, email, password) VALUES ($1, $2, $3) RETURNING *`,
    [input.name.trim(), input.email.toLowerCase(), hashed]
  );
  const admin = result.rows[0];

  const user: AuthedRequestUser = {
    id: admin.id,
    name: admin.name,
    email: admin.email,
    role: admin.role,
  };
  return { user, token: signToken(user) };
}

export async function loginAdmin(input: AdminLoginInput) {
  const result = await pool.query<AdminRow>("SELECT * FROM admins WHERE email = $1", [
    input.email.toLowerCase(),
  ]);
  if (result.rows.length === 0) {
    throw new UnauthorizedError("Invalid email or password.");
  }
  const admin = result.rows[0];

  const valid = await bcrypt.compare(input.password, admin.password);
  if (!valid) {
    throw new UnauthorizedError("Invalid email or password.");
  }

  const user: AuthedRequestUser = {
    id: admin.id,
    name: admin.name,
    email: admin.email,
    role: admin.role,
  };
  return { user, token: signToken(user) };
}

// ---------------------------------------------------------------------------
// Admin management — used by the "Admins" page in the dashboard so a signed-in
// admin can invite teammates. Deliberately separate from registerAdmin() above:
// this path always requires an authenticated actor and always audits.
// ---------------------------------------------------------------------------

export interface AdminSummary {
  id: string;
  name: string;
  email: string;
  role: string;
  createdAt: Date;
}

function toSummary(row: AdminRow): AdminSummary {
  return { id: row.id, name: row.name, email: row.email, role: row.role, createdAt: row.created_at };
}

export async function listAdmins(): Promise<AdminSummary[]> {
  const result = await pool.query<AdminRow>("SELECT * FROM admins ORDER BY created_at ASC");
  return result.rows.map(toSummary);
}

export async function createAdmin(
  input: AdminRegisterInput,
  actor: string
): Promise<AdminSummary> {
  const existing = await pool.query<AdminRow>("SELECT id FROM admins WHERE email = $1", [
    input.email.toLowerCase(),
  ]);
  if (existing.rows.length > 0) {
    throw new ConflictError("An admin account with this email already exists.");
  }

  const hashed = await bcrypt.hash(input.password, SALT_ROUNDS);
  const result = await pool.query<AdminRow>(
    `INSERT INTO admins (name, email, password) VALUES ($1, $2, $3) RETURNING *`,
    [input.name.trim(), input.email.toLowerCase(), hashed]
  );

  await recordAudit(actor, "Created admin account", `${input.name.trim()} <${input.email.toLowerCase()}>`);

  return toSummary(result.rows[0]);
}

export async function deleteAdmin(id: string, currentAdminId: string, actor: string): Promise<void> {
  if (id === currentAdminId) {
    throw new ForbiddenError("You can't remove your own admin account while signed in.");
  }

  const target = await pool.query<AdminRow>("SELECT * FROM admins WHERE id = $1", [id]);
  if (target.rows.length === 0) {
    throw new NotFoundError("Admin not found.");
  }

  const countResult = await pool.query<{ count: string }>("SELECT COUNT(*)::text AS count FROM admins");
  if (Number(countResult.rows[0].count) <= 1) {
    throw new ForbiddenError("Can't remove the last remaining admin account.");
  }

  await pool.query("DELETE FROM admins WHERE id = $1", [id]);
  await recordAudit(actor, "Removed admin account", `${target.rows[0].name} <${target.rows[0].email}>`);
}
