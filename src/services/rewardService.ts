import { pool } from "../config/db";
import { NotFoundError } from "../utils/errors";
import { toRewardDTO, type RewardRow, type RewardDTO } from "../types";
import type { CreateRewardInput, UpdateRewardInput } from "../validators";
import { recordAudit } from "./auditService";

export async function listRewards(status?: "active" | "inactive"): Promise<RewardDTO[]> {
  const result = status
    ? await pool.query<RewardRow>("SELECT * FROM rewards WHERE status = $1 ORDER BY required_points ASC", [status])
    : await pool.query<RewardRow>("SELECT * FROM rewards ORDER BY required_points ASC");
  return result.rows.map(toRewardDTO);
}

export async function getRewardById(id: string): Promise<RewardDTO> {
  const result = await pool.query<RewardRow>("SELECT * FROM rewards WHERE id = $1", [id]);
  if (result.rows.length === 0) throw new NotFoundError("Reward not found.");
  return toRewardDTO(result.rows[0]);
}

export async function createReward(input: CreateRewardInput, actor: string): Promise<RewardDTO> {
  const result = await pool.query<RewardRow>(
    `INSERT INTO rewards (name, description, required_points, status)
     VALUES ($1, $2, $3, $4) RETURNING *`,
    [input.name.trim(), input.description ?? "", input.requiredPoints, input.status ?? "active"]
  );
  await recordAudit(actor, "Created reward", input.name.trim());
  return toRewardDTO(result.rows[0]);
}

export async function updateReward(
  id: string,
  input: UpdateRewardInput,
  actor: string
): Promise<RewardDTO> {
  const current = await getRewardById(id);

  const fields: string[] = [];
  const params: unknown[] = [];

  if (input.name !== undefined) {
    params.push(input.name.trim());
    fields.push(`name = $${params.length}`);
  }
  if (input.description !== undefined) {
    params.push(input.description);
    fields.push(`description = $${params.length}`);
  }
  if (input.requiredPoints !== undefined) {
    params.push(input.requiredPoints);
    fields.push(`required_points = $${params.length}`);
  }
  if (input.status !== undefined) {
    params.push(input.status);
    fields.push(`status = $${params.length}`);
  }

  if (fields.length === 0) return current;

  params.push(id);
  const result = await pool.query<RewardRow>(
    `UPDATE rewards SET ${fields.join(", ")} WHERE id = $${params.length} RETURNING *`,
    params
  );

  await recordAudit(actor, "Updated reward", `${current.name} → ${input.status ?? current.status}`);

  return toRewardDTO(result.rows[0]);
}

export async function deleteReward(id: string, actor: string): Promise<void> {
  const current = await getRewardById(id);
  await pool.query("DELETE FROM rewards WHERE id = $1", [id]);
  await recordAudit(actor, "Deleted reward", current.name);
}

export async function setRewardImage(id: string, imagePath: string, actor: string): Promise<RewardDTO> {
  const result = await pool.query<RewardRow>(
    "UPDATE rewards SET image = $1 WHERE id = $2 RETURNING *",
    [imagePath, id]
  );
  if (result.rows.length === 0) throw new NotFoundError("Reward not found.");
  await recordAudit(actor, "Updated reward image", result.rows[0].name);
  return toRewardDTO(result.rows[0]);
}
