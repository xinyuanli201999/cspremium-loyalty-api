import { createApp } from "./app";
import { env } from "./config/env";
import { pool } from "./config/db";

async function main() {
  // Fail fast if the database is unreachable.
  await pool.query("SELECT 1");

  const app = createApp();
  app.listen(env.port, () => {
    // eslint-disable-next-line no-console
    console.log(`Loyalty API listening on http://localhost:${env.port}`);
    // eslint-disable-next-line no-console
    console.log(`Environment: ${env.nodeEnv}`);
  });
}

main().catch((err) => {
  // eslint-disable-next-line no-console
  console.error("Failed to start server:", err);
  process.exit(1);
});
