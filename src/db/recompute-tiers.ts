import { pool } from "../config/db";
import { tierForPoints } from "../utils/helpers";

interface Row {
  id: string;
  member_id: string;
  name: string;
  total_earned: number;
  tier: "Standard" | "Gold" | "VIP";
}

/**
 * Recomputes every customer's tier from their current total_earned, using
 * whatever thresholds are currently defined in tierForPoints(). Safe to run
 * any time you change the thresholds and want existing customers to reflect
 * them immediately, instead of waiting for their next points transaction
 * (which is the only other time tier gets recalculated).
 */
async function recomputeTiers() {
  const result = await pool.query<Row>(
    "SELECT id, member_id, name, total_earned, tier FROM customers ORDER BY member_id ASC"
  );

  let changed = 0;

  for (const row of result.rows) {
    const correctTier = tierForPoints(row.total_earned);
    if (correctTier !== row.tier) {
      await pool.query("UPDATE customers SET tier = $1 WHERE id = $2", [correctTier, row.id]);
      console.log(
        `  ↳ ${row.member_id} ${row.name}: ${row.tier} → ${correctTier} (${row.total_earned} pts earned)`
      );
      changed++;
    }
  }

  console.log(
    changed === 0
      ? "All customers already match the current tier thresholds."
      : `Updated ${changed} of ${result.rows.length} customers.`
  );
}

recomputeTiers()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error("Failed to recompute tiers:", err);
    process.exit(1);
  });
