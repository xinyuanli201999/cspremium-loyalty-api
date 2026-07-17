import type { PoolClient } from "pg";
import { pool } from "../config/db";

export async function recordAudit(
  actor: string,
  action: string,
  target: string,
  client?: PoolClient
) {
  const executor = client ?? pool;
  await executor.query(
    `INSERT INTO audit_logs (actor, action, target) VALUES ($1, $2, $3)`,
    [actor, action, target]
  );
}
