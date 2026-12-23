import test from "node:test";
import assert from "node:assert/strict";
import {
  connectMtAccount, executeTrade, getMtAccount, setKillSwitch, validateTrade,
} from "../src/metaapi.js";

// Fake D1 for user_mt_accounts + mt_trade_orders.
function fakeEnv() {
  const accounts = new Map();
  const orders = [];
  return {
    accounts, orders, METAAPI_TOKEN: "test-token",
    DB: {
      prepare(sql) {
        return {
          bind(...args) {
            return {
              first: async () => {
                if (/FROM user_mt_accounts/.test(sql)) return accounts.get(args[0]) || null;
                throw new Error(`unexpected first(): ${sql}`);
              },
              run: async () => {
                if (/^INSERT INTO user_mt_accounts/.test(sql)) {
                  accounts.set(args[0], {
                    user_id: args[0], metaapi_account_id: args[1], login: args[2],
                    server: args[3], platform: args[4], account_type: args[5],
                    kill_switch: 0, created_at: args[6], updated_at: args[7],
                  });
                } else if (/^UPDATE user_mt_accounts SET kill_switch/.test(sql)) {
                  accounts.get(args[2]).kill_switch = args[0];
                } else if (/^DELETE FROM user_mt_accounts/.test(sql)) {
                  accounts.delete(args[0]);
                } else if (/^INSERT INTO mt_trade_orders/.test(sql)) {
                  orders.push(args);
                } else {
                  throw new Error(`unexpected run(): ${sql}`);
                }
                return { success: true };
              },
            };
          },
        };
      },
    },
  };
}

const USER = { id: 7, username: "trader" };
const CONNECT = { login: "12345678", password: "secret", server: "Exness-MT5Real", platform: "mt5", account_type: "demo" };

function fakeFetch(calls, tradeResult = { orderId: "99", stringCode: "TRADE_RETCODE_DONE" }) {
  return async (url, options) => {
    calls.push({ url, options });
    const body = url.endsWith("/trade") ? tradeResult
      : url.endsWith("/deploy") ? {}
      : { id: "meta-1", state: "DEPLOYED" };
    return { ok: true, status: 200, json: async () => body };
  };
}

test("connect provisions and deploys without storing the MT password", async () => {
  const env = fakeEnv();
  const calls = [];
  const out = await connectMtAccount(env, USER, CONNECT, fakeFetch(calls));
  assert.equal(out.connected, true);
  assert.equal(out.account_type, "demo");
  assert.equal(calls.length, 2); // create + deploy
  assert.ok(!JSON.stringify([...env.accounts.values()]).includes("secret"));
  assert.equal((await getMtAccount(env, USER)).login, "12345678");
});

test("trade validation rejects wrong-side stops and off-grid lots", () => {
  assert.throws(() => validateTrade({ symbol: "EURUSD", side: "BUY", volume: 0.1, entry: 1.1, stop_loss: 1.2 }),
    (e) => e.status === 422);
  assert.throws(() => validateTrade({ symbol: "EURUSD", side: "BUY", volume: 0.105 }),
    (e) => e.status === 422);
  assert.throws(() => validateTrade({ symbol: "NOPE", side: "BUY", volume: 0.1 }),
    (e) => e.status === 422);
});

test("manual-confirm trade places the order and records it; kill switch stops it", async () => {
  const env = fakeEnv();
  const calls = [];
  await connectMtAccount(env, USER, CONNECT, fakeFetch(calls));
  const out = await executeTrade(env, USER,
    { symbol: "EURUSD", side: "BUY", volume: 0.1, entry: 1.1, stop_loss: 1.09, take_profit: 1.115 },
    fakeFetch(calls));
  assert.equal(out.status, "sent");
  assert.equal(out.order_id, "99");
  const tradeCall = calls.at(-1);
  const payload = JSON.parse(tradeCall.options.body);
  assert.equal(payload.actionType, "ORDER_TYPE_BUY");
  assert.equal(payload.volume, 0.1);
  assert.equal(payload.stopLoss, 1.09);
  assert.equal(env.orders.length, 1);

  await setKillSwitch(env, USER, { kill_switch: true });
  await assert.rejects(
    executeTrade(env, USER, { symbol: "EURUSD", side: "BUY", volume: 0.1 }, fakeFetch(calls)),
    (e) => e.status === 403);
});

test("live accounts need explicit live confirmation", async () => {
  const env = fakeEnv();
  const calls = [];
  await connectMtAccount(env, USER, { ...CONNECT, account_type: "live" }, fakeFetch(calls));
  await assert.rejects(
    executeTrade(env, USER, { symbol: "EURUSD", side: "SELL", volume: 0.1 }, fakeFetch(calls)),
    (e) => e.status === 422);
  const out = await executeTrade(env, USER,
    { symbol: "EURUSD", side: "SELL", volume: 0.1, confirm_live: true }, fakeFetch(calls));
  assert.equal(out.status, "sent");
});

test("missing MetaApi token fails closed with a clear message", async () => {
  const env = fakeEnv();
  delete env.METAAPI_TOKEN;
  await assert.rejects(connectMtAccount(env, USER, CONNECT, fakeFetch([])),
    (e) => e.status === 503 && /MetaApi token/.test(e.message));
});
