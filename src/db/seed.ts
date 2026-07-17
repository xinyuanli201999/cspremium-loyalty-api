import bcrypt from "bcryptjs";
import { pool } from "../config/db";
import { formatMemberId, generateReference, tierForPoints } from "../utils/helpers";

interface SeedCustomer {
  name: string;
  phone: string;
  email?: string;
  purchases: { points: number; reason: string; daysAgo: number }[];
  redemptions?: { points: number; reason: string; daysAgo: number }[];
}

const seedCustomers: SeedCustomer[] = [
  {
    name: "Sokha Chan",
    phone: "0977123456",
    email: "sokha.chan@brightcorp.com",
    purchases: [
      { points: 500, reason: "Corporate Gift Purchase", daysAgo: 150 },
      { points: 780, reason: "Anniversary Hamper Order", daysAgo: 40 },
    ],
    redemptions: [{ points: 300, reason: "Engraved Pen Set", daysAgo: 12 }],
  },
  {
    name: "Dara Pich",
    phone: "0912345678",
    email: "dara.pich@meridiangifts.com",
    purchases: [{ points: 630, reason: "Anniversary Gift Boxes", daysAgo: 20 }],
    redemptions: [{ points: 200, reason: "Insulated Tumbler", daysAgo: 10 }],
  },
  {
    name: "Lyheng Ros",
    phone: "0965558822",
    email: "lyheng@parkview.biz",
    purchases: [
      { points: 2650, reason: "Onboarding Merch Bundle", daysAgo: 200 },
      { points: 350, reason: "Festive Hamper Order", daysAgo: 9 },
    ],
    redemptions: [{ points: 750, reason: "Wireless Speaker Set", daysAgo: 120 }],
  },
  {
    name: "Sreymom Kong",
    phone: "0889991122",
    purchases: [{ points: 90, reason: "Desk Calendar Set", daysAgo: 60 }],
  },
  {
    name: "Vichea Sok",
    phone: "0977445566",
    email: "vichea.sok@apextrading.kh",
    purchases: [{ points: 1560, reason: "Client Appreciation Gifts", daysAgo: 300 }],
    redemptions: [{ points: 1000, reason: "Leather Portfolio", daysAgo: 150 }],
  },
  {
    name: "Bopha Nhem",
    phone: "0933221144",
    email: "bopha@nhementerprise.com",
    purchases: [{ points: 1975, reason: "New Office Welcome Kits (x50)", daysAgo: 10 }],
  },
  {
    name: "Pisach Heng",
    phone: "0966778899",
    purchases: [{ points: 320, reason: "Corporate Gift Purchase", daysAgo: 75 }],
  },
  {
    name: "Chantha Vong",
    phone: "0955443322",
    email: "chantha.v@sunriseholdings.com",
    purchases: [
      { points: 3200, reason: "Yearly Contract Bonus Gifts", daysAgo: 250 },
      { points: 900, reason: "Corporate Gift Purchase", daysAgo: 5 },
    ],
    redemptions: [{ points: 400, reason: "Leather Portfolio", daysAgo: 90 }],
  },
];

async function seed() {
  console.log("Seeding database...");

  const adminEmail = "admin@meridiangifts.com";
  const adminPassword = "password123";
  const hashed = await bcrypt.hash(adminPassword, 10);

  await pool.query(
    `INSERT INTO admins (name, email, password)
     VALUES ($1, $2, $3)
     ON CONFLICT (email) DO NOTHING`,
    ["Sreyneang", adminEmail, hashed]
  );
  console.log(`  ↳ admin ready: ${adminEmail} / ${adminPassword}`);

  const rewardRows = [
    { name: "Engraved Pen Set", description: "Walnut-cased twin pen set with personalized engraving.", requiredPoints: 300 },
    { name: "Insulated Tumbler", description: "600ml double-walled steel tumbler, laser-etched logo.", requiredPoints: 100 },
    { name: "Leather Portfolio", description: "Full-grain leather A5 portfolio with notepad.", requiredPoints: 400 },
    { name: "Wireless Speaker Set", description: "Pair of premium wireless speakers, gift-boxed.", requiredPoints: 750 },
    { name: "Desk Calendar Set", description: "Annual desk calendar with brass stand.", requiredPoints: 90 },
    { name: "Bamboo Gift Hamper", description: "Curated hamper of local snacks and teas.", requiredPoints: 220 },
  ];

  for (const r of rewardRows) {
    await pool.query(
      `INSERT INTO rewards (name, description, required_points, status)
       VALUES ($1, $2, $3, 'active')
       ON CONFLICT DO NOTHING`,
      [r.name, r.description, r.requiredPoints]
    );
  }
  console.log(`  ↳ ${rewardRows.length} rewards ready`);

  for (const c of seedCustomers) {
    const existing = await pool.query("SELECT id FROM customers WHERE phone = $1", [c.phone]);
    if (existing.rows.length > 0) {
      console.log(`  ↳ skipping ${c.name} (already exists)`);
      continue;
    }

    const client = await pool.connect();
    try {
      await client.query("BEGIN");

      const seq = await client.query("SELECT nextval('member_id_seq')");
      const memberId = formatMemberId(Number(seq.rows[0].nextval));

      const joinedDaysAgo = Math.max(...c.purchases.map((p) => p.daysAgo)) + 5;
      const createdAt = new Date(Date.now() - joinedDaysAgo * 86400000);

      const customerResult = await client.query(
        `INSERT INTO customers (member_id, name, phone, email, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $5)
         RETURNING id`,
        [memberId, c.name, c.phone, c.email ?? null, createdAt]
      );
      const customerId = customerResult.rows[0].id;

      let balance = 0;
      let earned = 0;
      let redeemed = 0;

      const events = [
        ...c.purchases.map((p) => ({ ...p, kind: "earn" as const })),
        ...(c.redemptions ?? []).map((r) => ({ ...r, kind: "redeem" as const })),
      ].sort((a, b) => b.daysAgo - a.daysAgo);

      for (const e of events) {
        const createdAtTxn = new Date(Date.now() - e.daysAgo * 86400000);
        if (e.kind === "earn") {
          balance += e.points;
          earned += e.points;
          await client.query(
            `INSERT INTO point_transactions
              (customer_id, type, points, balance_after, reason, reference, purchase_amount, created_by, created_at)
             VALUES ($1, 'earn', $2, $3, $4, $5, $6, $7, $8)`,
            [customerId, e.points, balance, e.reason, generateReference("INV"), e.points, "Admin — Sreyneang", createdAtTxn]
          );
        } else {
          balance -= e.points;
          redeemed += e.points;
          await client.query(
            `INSERT INTO point_transactions
              (customer_id, type, points, balance_after, reason, reference, created_by, created_at)
             VALUES ($1, 'redeem', $2, $3, $4, $5, $6, $7)`,
            [customerId, -e.points, balance, `Redeemed: ${e.reason}`, generateReference("RDM"), "Admin — Sreyneang", createdAtTxn]
          );
        }
      }

      const tier = tierForPoints(earned);
      await client.query(
        `UPDATE customers SET total_points = $1, total_earned = $2, total_redeemed = $3, tier = $4 WHERE id = $5`,
        [balance, earned, redeemed, tier, customerId]
      );

      await client.query(
        `INSERT INTO audit_logs (actor, action, target, created_at) VALUES ($1, $2, $3, $4)`,
        ["Admin — Sreyneang", "Created customer", `${memberId} · ${c.name}`, createdAt]
      );

      await client.query("COMMIT");
      console.log(`  ↳ seeded ${c.name} (${memberId}) — balance ${balance}`);
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    } finally {
      client.release();
    }
  }

  console.log("Seed complete.");
}

seed()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error("Seed failed:", err);
    process.exit(1);
  });
