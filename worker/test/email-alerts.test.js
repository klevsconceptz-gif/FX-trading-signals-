import test from "node:test";
import assert from "node:assert/strict";
import { subscribeEmail, validateEmail } from "../src/emailAlerts.js";

test("validates and normalizes email", () => {
  assert.equal(validateEmail("  Trader@Example.COM "), "trader@example.com");
  assert.throws(() => validateEmail("not-an-email"), (e) => e.status === 422);
});

test("subscribe stores one row per address", async () => {
  const rows = [];
  const env = { DB: { prepare(sql) { return { bind(...a) { return {
    run: async () => { rows.push(a); return { success: true }; } }; } }; } } };
  const out = await subscribeEmail(env, { email: "a@b.com", source: "landing" }, 1000);
  assert.equal(out.subscribed, true);
  assert.deepEqual(rows[0], ["a@b.com", "landing", 1000, 1000]);
});
