import test from "node:test";
import assert from "node:assert/strict";
import { confirmPayment } from "../src/billing.js";

// Fake D1 (same shape as admin-crud.test.js): first() answers a lookup, batch() records writes.
function fakeDb(payment) {
  const writes = [];
  return {
    writes,
    prepare(sql) {
      return {
        bind(...args) {
          return {
            sql,
            args,
            first: async () => (/FROM payments WHERE id = \?/.test(sql) ? payment : null),
            all: async () => ({ results: [] }),
            run: async () => { writes.push({ sql, args }); return { meta: { changes: 1 } }; },
          };
        },
      };
    },
    batch: async (statements) => {
      writes.push(...statements.map((s) => ({ sql: s.sql, args: s.args })));
      return statements.map(() => ({ meta: { changes: 1 } }));
    },
  };
}

const operator = "ops_two";
const unreferenced = { id: 4, user_id: 2, plan: "starter", status: "awaiting_payment", reference: null, invoice: "INV-4", decision_note: null };
const submitted = { ...unreferenced, status: "submitted", reference: "WIRE-REF-778812" };

test("an invoice with no reference cannot be confirmed without a note, and the refusal writes nothing", async () => {
  const db = fakeDb(unreferenced);
  await assert.rejects(confirmPayment({ DB: db }, 4, operator, "ok"), (e) => e.status === 422 && /no submitted reference/.test(e.message));
  await assert.rejects(confirmPayment({ DB: db }, 4, operator, ""), (e) => e.status === 422);
  assert.equal(db.writes.length, 0);
});

test("an invoice with no reference can be confirmed with a note; the update covers both open statuses and the audit says no reference", async () => {
  const db = fakeDb(unreferenced);
  const out = await confirmPayment({ DB: db }, 4, operator, "wire received, amount and reference checked");
  assert.equal(out.ok, true);
  const update = db.writes.find((w) => /UPDATE payments/.test(w.sql));
  assert.match(update.sql, /WHERE id = \? AND status IN \('awaiting_payment', 'submitted'\)/);
  const audit = db.writes.find((w) => /INSERT OR IGNORE INTO admin_audit_events/.test(w.sql));
  assert.match(audit.sql, /\(no reference was submitted\)/);
  assert.ok(db.writes.some((w) => /INSERT OR IGNORE INTO access_grants/.test(w.sql)), "grant is written");
});

test("a submitted invoice is confirmed without a note, as before; the audit marker is decided by the reference in the database", async () => {
  const db = fakeDb(submitted);
  await confirmPayment({ DB: db }, 4, operator, "");
  const audit = db.writes.find((w) => /INSERT OR IGNORE INTO admin_audit_events/.test(w.sql));
  // The marker is a SQL CASE on p.reference, so it is only added when no reference was submitted.
  assert.match(audit.sql, /CASE WHEN p\.reference IS NULL THEN ' \(no reference was submitted\)' ELSE '' END/);
});

test("a confirmed or rejected invoice is refused and writes nothing", async () => {
  for (const status of ["confirmed", "rejected", "cancelled"]) {
    const db = fakeDb({ ...submitted, status });
    await assert.rejects(confirmPayment({ DB: db }, 4, operator, "bank statement matched"),
      (e) => e.status === 409 && /only open invoices can be confirmed/.test(e.message), status);
    assert.equal(db.writes.length, 0, status);
  }
});

test("an unknown invoice is a 404", async () => {
  const db = fakeDb(null);
  await assert.rejects(confirmPayment({ DB: db }, 99, operator, "bank statement matched"), (e) => e.status === 404);
});
