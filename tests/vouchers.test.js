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
  const voucherIds = [];
  t.after(async () => {
    server.close();
    try {
      await pool.query("DELETE FROM customers WHERE id IN ($1,$2)", [customerId, other]);
      await pool.query("DELETE FROM vouchers WHERE id=ANY($1::uuid[])", [voucherIds]);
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
  async function createVoucher(createdBy) {
    const { id, createdBy: creator } = await data("vouchers", { name: "Welcome", amount: 10, pointsCost: 5, createdBy });
    voucherIds.push(id);
    assert.equal(creator, createdBy?.trim() ?? actor);
    return id;
  }
  function remove(id, role = "admin") {
    const access = jwt.sign({ name: actor, role }, env.jwtSecret);
    return fetch(`http://127.0.0.1:${server.address().port}/api/vouchers/${id}`, {
      method: "DELETE",
      headers: { Authorization: "Bearer " + access }
    });
  }
  function edit(id, role = "admin") {
    const access = jwt.sign({ name: actor, role }, env.jwtSecret);
    return fetch(`http://127.0.0.1:${server.address().port}/api/vouchers/${id}`, {
      method: "PUT",
      headers: { Authorization: "Bearer " + access, "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Edited", amount: 15, expiryDate: "2099-05-15" })
    });
  }
  const disposable = await createVoucher();
  assert.equal((await edit(disposable, "staff")).status, 403);
  const edited = (await (await edit(disposable)).json()).data;
  assert.equal(edited.name, "Edited");
  assert.equal(edited.amount, 15);
  assert.equal(edited.pointsCost, null);
  assert.equal(edited.createdBy, actor);
  assert.equal(edited.fixedExpiresAt, "2099-05-15T16:59:59.999Z");
  assert.equal((await remove(disposable, "staff")).status, 403);
  assert.equal((await remove(disposable)).status, 204);
  assert.equal((await remove(disposable)).status, 404);
  function batch(quantity, role = "admin") {
    return fetch(`http://127.0.0.1:${server.address().port}/api/vouchers/batch`, {
      method: "POST",
      headers: { Authorization: "Bearer " + jwt.sign({ name: actor, role }, env.jwtSecret), "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Batch", amount: 12, pointsCost: 3, validityDays: 14, quantity })
    });
  }
  assert.equal((await batch(2, "staff")).status, 403);
  for (const n of [0, 1.5, 101]) assert.equal((await batch(n)).status, 422);
  const copies = (await (await batch(3)).json()).data;
  const ids = copies.map(v => v.id);
  voucherIds.push(...ids);
  assert.equal(new Set(ids).size, 3);
  assert.ok(copies.every(v => v.amount === 12 && v.validityDays === 14 && v.pointsCost === 3));
  const available = (await data("vouchers")).filter(v => ids.includes(v.id) && !v.issued && !v.customerId);
  assert.equal(available.length, 3);
  assert.equal((await pool.query("SELECT target FROM audit_logs WHERE actor=$1 AND target=ANY($2::text[])", [actor, ids])).rowCount, 3);
  const dated = { name: "Dated", amount: 10, expiryDate: "2099-05-15" };
  assert.equal((await api("vouchers", { ...dated, expiryDate: "2000-01-01" })).status, 422);
  const fixed = await data("vouchers", dated);
  voucherIds.push(fixed.id);
  assert.equal(fixed.fixedExpiresAt, "2099-05-15T16:59:59.999Z");
  const datedGift = await data("vouchers/issue", { customerId: other, voucherId: fixed.id });
  assert.equal(datedGift.expiresAt, fixed.fixedExpiresAt);
  const voucherId = await createVoucher("  Dara  ");
  assert.equal((await data("vouchers")).find(v => v.id === voucherId).createdBy, "Dara");
  const audit = await pool.query("SELECT actor FROM audit_logs WHERE target=$1 AND action='Created voucher'", [voucherId]);
  assert.equal(audit.rows[0].actor, actor);
  const issue = { customerId, voucherId };
  assert.equal((await api("vouchers/exchange", issue)).status, 422);
  assert.equal((await data("vouchers")).find(v => v.id === voucherId).customerName, null);
  const gift = await data("vouchers/issue", issue);
  assert.equal((await data("vouchers")).find(v => v.id === voucherId).customerName, "Test");
  assert.equal((await data("vouchers")).find(v => v.id === voucherId).issued, true);
  assert.equal((await edit(voucherId)).status, 409);
  assert.equal((await remove(voucherId)).status, 409);
  assert.equal((await api("vouchers/issue", issue)).status, 409);
  assert.equal((await api("vouchers/issue", { customerId: other, voucherId })).status, 409);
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
  assert.equal((await api("vouchers/exchange", issue)).status, 409);
  const exchanged = await data("vouchers/exchange", { customerId, voucherId: await createVoucher() });
  async function transfer(id, role = "admin", to = other) {
    return fetch(`http://127.0.0.1:${server.address().port}/api/vouchers/reassign`, {
      method: "POST",
      headers: { Authorization: "Bearer " + jwt.sign({ name: actor, role }, env.jwtSecret), "Content-Type": "application/json" },
      body: JSON.stringify({ voucherId: id, fromCustomerId: customerId, customerId: to })
    });
  }
  async function voucherFor(code) {
    return (await pool.query("SELECT voucher_id FROM customer_vouchers WHERE code=$1", [code])).rows[0].voucher_id;
  }
  assert.equal((await transfer(await voucherFor(exchanged.code))).status, 409);
  assert.equal((await transfer(voucherId)).status, 409);
  const free = await data("points/add", { customerId, voucherCode: exchanged.code, purchaseAmount: 8 });
  assert.equal(free.transaction.points, 0);
  assert.equal(free.customer.totalPoints, 0);
  assert.equal(free.customer.totalRedeemed, 5);
  assert.equal((await api("points/add", { ...sale, voucherCode: exchanged.code })).status, 409);
  const expired = await data("vouchers/issue", { customerId, voucherId: await createVoucher() });
  await pool.query("UPDATE customer_vouchers SET expires_at=now() WHERE code=$1", [expired.code]);
  assert.equal((await api("points/add", { ...sale, voucherCode: expired.code })).status, 409);
  assert.equal((await transfer(await voucherFor(expired.code))).status, 409);
  const transferable = await createVoucher();
  const original = await data("vouchers/issue", { customerId, voucherId: transferable });
  assert.equal((await data("vouchers")).find(v => v.id === transferable).canReassign, true);
  assert.equal((await transfer(transferable, "staff")).status, 403);
  assert.equal((await transfer(transferable, "admin", customerId)).status, 422);
  const moves = await Promise.all([transfer(transferable), transfer(transferable)]);
  assert.deepEqual(moves.map(r => r.status).sort(), [204, 409]);
  const moved = (await data("customers/" + other + "/vouchers")).find(v => v.voucherId === transferable);
  assert.equal(moved.expiresAt, original.expiresAt);
  assert.notEqual(moved.code, original.code);
  assert.equal((await api("vouchers/validate", { ...sale, voucherCode: original.code })).status, 409);
  assert.equal((await api("vouchers/validate", { ...sale, customerId: other, voucherCode: moved.code })).status, 200);
  const history = await pool.query("SELECT actor FROM audit_logs WHERE action='Reassigned voucher' AND target=$1",
    [transferable + " from " + customerId + " to " + other]);
  assert.deepEqual(history.rows, [{ actor }]);
  const wallet = await data("customers/" + customerId + "/vouchers");
  assert.deepEqual(wallet.map(v => v.status).sort(), ["expired","used","used"]);
  const manual = await data("points/add", { customerId, points: 4, reason: "Bonus" });
  assert.equal(manual.customer.totalPoints, 4);
  const codes = [];
  for (let i = 0; i < 2; i++) {
    const issued = await data("vouchers/issue", { customerId, voucherId: await createVoucher() });
    codes.push(issued.code);
  }
  const combined = { customerId, voucherCodes: codes, purchaseAmount: 25.75 };
  assert.equal((await api("points/add", { ...combined, voucherCodes: [codes[0], codes[0]] })).status, 422);
  assert.equal((await api("points/add", { ...combined, voucherCodes: [codes[0], expired.code] })).status, 409);
  assert.deepEqual(await data("vouchers/validate", combined),
    { grossAmount: 25.75, discount: 20, netAmount: 5.75, points: 5 });
  const checkout = await data("points/add", combined);
  assert.equal(checkout.customer.totalPoints, 9);
  const redeemed = (await data("customers/" + customerId + "/vouchers")).filter(v => codes.includes(v.code));
  assert.equal(redeemed.length, 2);
  assert.ok(redeemed.every(v => v.status === "used" && v.purchaseId === checkout.transaction.id));
  assert.equal((await api("points/add", combined)).status, 409);
  const lastId = await createVoucher();
  const claims = await Promise.all([customerId, other].map(id =>
    api("vouchers/issue", { customerId: id, voucherId: lastId })));
  assert.deepEqual(claims.map(r => r.status).sort(), [201, 409]);
});
