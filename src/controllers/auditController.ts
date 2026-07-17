import type { Response } from "express";
import { asyncRoute } from "../middleware/asyncRoute";
import type { AuthedRequest } from "../middleware/auth";
import { pool } from "../config/db";

interface AuditLogRow {
  id: string;
  actor: string;
  action: string;
  target: string;
  created_at: Date;
}

export const list = asyncRoute(async (req: AuthedRequest, res: Response) => {
  const page = Math.max(1, Number(req.query.page ?? 1));
  const pageSize = Math.min(100, Math.max(1, Number(req.query.pageSize ?? 20)));
  const offset = (page - 1) * pageSize;

  const countResult = await pool.query<{ count: string }>("SELECT COUNT(*)::text AS count FROM audit_logs");
  const total = Number(countResult.rows[0].count);

  const result = await pool.query<AuditLogRow>(
    `SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT $1 OFFSET $2`,
    [pageSize, offset]
  );

  const items = result.rows.map((row) => ({
    id: row.id,
    actor: row.actor,
    action: row.action,
    target: row.target,
    createdAt: row.created_at,
  }));

  res.json({
    data: {
      items,
      page,
      pageSize,
      total,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    },
  });
});
