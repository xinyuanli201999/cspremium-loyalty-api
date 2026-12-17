const { test } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { once } = require("node:events");
const jwt = require("jsonwebtoken");
const { createApp } = require("../src/app");
const { pool } = require("../src/config/db");
const { env } = require("../src/config/env");

test("gift, single-use checkout and points exchange", async t => {
  const actor = randomUUID();
  const server = createApp().listen(0, "127.0.0.1");
  await once(server, "listening");
  const token = jwt.sign({ name: actor }, env.jwtSecret);
  const customerId = randomUUID();
  const other = randomUUID();
  let voucherId;
  t.after(async () => {
    server.close();
    try {
      await pool.query("DELETE FROM customers WHERE id IN ($1,$2)", [customerId, other]);
      await pool.query("DELETE FROM vouchers WHERE id=$1", [voucherId]);
      await pool.query("DELETE FROM audit_logs WHERE actor=$1", [actor]);
    } finally {
      await pool.end();
    }
  });
  for (const id of [customerId, other]) {
    await pool.query("INSERT INTO customers(id,member_id,name,phone) VALUES ($1,$2,'Test',$2)", [id,id]);
  }
  async function api(path, body, auth = true) {
    return fetch(`http://127.0.0.1:${server.address().port}/api/${path}`, {
      method: body ? "POST" : "GET",
      headers: { "Content-Type": "application/json", Authorization: auth ? "Bearer " + token : "" },
      body: JSON.stringify(body)
    });
  }
  async function data(path, body) {
    const res = await api(path, body);
    const json = await res.json();
    assert.ok(res.ok, JSON.stringify(json));
    return json.data;
  }
  assert.equal((await api("vouchers", undefined, false)).status, 401);
  voucherId = (await data("vouchers", { name: "Welcome", amount: 10, pointsCost: 5 })).id;
  const issue = { customerId, voucherId };
  assert.equal((await api("vouchers/exchange", issue)).status, 422);
  const gift = await data("vouchers/issue", issue);
  const sale = { customerId, voucherCode: gift.code, purchaseAmount: 15 };
  assert.equal((await api("points/add", { ...sale, customerId: other })).status, 409);
  assert.equal((await api("points/add", { ...sale, points: 15 })).status, 422);
  assert.deepEqual(await data("vouchers/validate", sale),
    { grossAmount: 15, discount: 10, netAmount: 5, points: 5 });
  const attempts = await Promise.all([api("points/add", sale), api("points/add", sale)]);
  assert.deepEqual(attempts.map(r => r.status).sort(), [201,409]);
  const result = (await attempts.find(r => r.ok).json()).data;
  assert.equal(result.transaction.purchaseAmount, 5);
  assert.equal(result.customer.totalPoints, 5);
  for (const path of ["vouchers/validate", "points/add"]) {
    const retry = await api(path, sale);
    assert.equal(retry.status, 409);
    assert.equal((await retry.json()).error.message, "Voucher already used");
  }
  const exchanged = await data("vouchers/exchange", issue);
  const free = await data("points/add", { customerId, voucherCode: exchanged.code, purchaseAmount: 8 });
  assert.equal(free.transaction.points, 0);
  assert.equal(free.customer.totalPoints, 0);
  assert.equal(free.customer.totalRedeemed, 5);
  assert.equal((await api("points/add", { ...sale, voucherCode: exchanged.code })).status, 409);
  const expired = await data("vouchers/issue", issue);
  await pool.query("UPDATE customer_vouchers SET expires_at=now() WHERE code=$1", [expired.code]);
  assert.equal((await api("points/add", { ...sale, voucherCode: expired.code })).status, 409);
  const wallet = await data("customers/" + customerId + "/vouchers");
  assert.deepEqual(wallet.map(v => v.status).sort(), ["expired","used","used"]);
  const manual = await data("points/add", { customerId, points: 4, reason: "Bonus" });
  assert.equal(manual.customer.totalPoints, 4);
});
