import test from "node:test";
import assert from "node:assert/strict";
import { validateBrokerId, getBrokerChoice, updateBrokerChoice, AUTO_TRADE_REASON } from "../src/brokerChoice.js";
import { BROKERS } from "../src/brokers.js";

// Fake D1 for user_broker_settings: a Map keyed by user_id.
function fakeEnv() {
  const rows = new Map();
  return {
    rows,
    DB: {
      prepare(sql) {
        return {
          bind(...args) {
            return {
              first: async () => {
                if (/SELECT broker_id FROM user_broker_settings/.test(sql)) {
                  const row = rows.get(args[0]);
                  return row ? { broker_id: row.broker_id } : null;
                }
                throw new Error(`unexpected first(): ${sql}`);
              },
              run: async () => {
                if (/^DELETE FROM user_broker_settings/.test(sql)) {
                  rows.delete(args[0]);
                } else if (/^INSERT INTO user_broker_settings/.test(sql)) {
                  rows.set(args[0], { broker_id: args[1], updated_at: args[2] });
                } else {
                  throw new Error(`unexpected run(): ${sql}`);
                }
                return {};
              },
            };
          },
        };
      },
    },
  };
}

const user = { id: 7 };

test("validateBrokerId accepts listed ids and null, and refuses anything else", () => {
  assert.equal(validateBrokerId(null), null);
  assert.equal(validateBrokerId(BROKERS[0].id), BROKERS[0].id);
  assert.throws(() => validateBrokerId("not-a-broker"), (e) => e.status === 422);
  assert.throws(() => validateBrokerId(42), (e) => e.status === 422);
  assert.throws(() => validateBrokerId(undefined), (e) => e.status === 422);
});

test("no choice reads as no broker, with auto-trade unavailable", async () => {
  const env = fakeEnv();
  const got = await getBrokerChoice(env, user);
  assert.equal(got.broker_id, null);
  assert.equal(got.auto_trade.available, false);
  assert.equal(got.auto_trade.reason, AUTO_TRADE_REASON);
});

test("saving a broker stores it and reports its features, never auto-trade", async () => {
  const env = fakeEnv();
  const id = BROKERS[0].id;
  const got = await updateBrokerChoice(env, user, { broker_id: id }, 1000);
  assert.equal(got.broker_id, id);
  assert.equal(got.features.api_type, BROKERS[0].api.type);
  assert.equal(got.auto_trade.available, false);
  assert.equal(env.rows.get(user.id).broker_id, id);
});

test("null clears the choice, and an unknown id is refused without storing", async () => {
  const env = fakeEnv();
  await updateBrokerChoice(env, user, { broker_id: BROKERS[0].id }, 1000);
  const cleared = await updateBrokerChoice(env, user, { broker_id: null }, 1001);
  assert.equal(cleared.broker_id, null);
  assert.equal(env.rows.has(user.id), false);
  await assert.rejects(updateBrokerChoice(env, user, { broker_id: "nope" }), (e) => e.status === 422);
  assert.equal(env.rows.has(user.id), false);
});

test("the body must carry broker_id", async () => {
  const env = fakeEnv();
  await assert.rejects(updateBrokerChoice(env, user, {}), (e) => e.status === 422);
  await assert.rejects(updateBrokerChoice(env, user, null), (e) => e.status === 422);
});
