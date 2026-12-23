import test from "node:test";
import assert from "node:assert/strict";
import { setAutoTrade, validateTrade } from "../src/metaapi.js";
import { runAutoTrades } from "../src/autoTrade.js";

const NOW = 1798060800; // fixed clock
const USER = { id: 7, role: "admin" };

function fakeEnv() {
  const account = {
    user_id: 7, metaapi_account_id: "meta-1", login: "123", server: "Exness-MT5Real",
    platform: "mt5", account_type: "live", kill_switch: 0, auto_trade: 1,
    auto_max_trades_day: 5, role: "admin",
  };
  const orders = [];
  const instructions = [
    { symbol: "EURUSD", action: "buy", entry: 1.1, stop: 1.09, target: 1.115, runner: 1.13, lots: 0.2 },
    { symbol: "GBPUSD", action: "wait", entry: 1.27, stop: 1.26, target: 1.285, lots: 0.1 },
  ];
  return {
    account, orders, METAAPI_TOKEN: "test-token",
    DB: {
      prepare(sql) {
        return {
          bind(...args) {
            return {
              first: async () => {
                if (/FROM signal_cache/.test(sql)) {
                  return args[0] === "scan"
                    ? { key: "scan", run_id: 1, generated_at: NOW - 600, data_source: "live (yfinance)", payload: "{}" }
                    : { key: "instructions", run_id: 1, generated_at: NOW - 600, data_source: "live",
                        payload: JSON.stringify({ instructions }) };
                }
                if (/FROM user_mt_accounts WHERE user_id/.test(sql)) return account;
                if (/FROM user_trade_settings/.test(sql)) return { lot_size: 0.1 };
                if (/COUNT\(\*\)/.test(sql)) return { n: orders.length };
                if (/FROM mt_trade_orders/.test(sql)) {
                  return orders.some((o) => o[1] === args[1]) ? { ok: 1 } : null;
                }
                throw new Error(`unexpected first(): ${sql}`);
              },
              all: async () => ({ results: account.auto_trade && !account.kill_switch ? [account] : [] }),
              run: async () => {
                if (/^UPDATE user_mt_accounts SET auto_trade/.test(sql)) {
                  account.auto_trade = args[0]; account.auto_max_trades_day = args[1];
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

function fakeFetch(calls) {
  return async (url, options) => {
    calls.push({ url, options });
    return { ok: true, status: 200,
             json: async () => ({ orderId: `o${calls.length}`, stringCode: "TRADE_RETCODE_DONE" }) };
  };
}

test("TP/SL validation: 1.5R plan passes, weak reward rejected", () => {
  const ok = validateTrade({ symbol: "EURUSD", side: "BUY", volume: 0.1, entry: 1.1,
    stop_loss: 1.09, take_profit: 1.115, runner: 1.13 });
  assert.equal(ok.runner, 1.13);
  assert.throws(() => validateTrade({ symbol: "EURUSD", side: "BUY", volume: 0.1, entry: 1.1,
    stop_loss: 1.09, take_profit: 1.105 }), (e) => e.status === 422);
});

test("auto-trade on live needs explicit confirm; kill switch blocks enabling", async () => {
  const env = fakeEnv();
  env.account.auto_trade = 0;
  await assert.rejects(setAutoTrade(env, USER, { auto_trade: true }, NOW), (e) => e.status === 422);
  const out = await setAutoTrade(env, USER, { auto_trade: true, confirm_live_auto: true }, NOW);
  assert.equal(out.auto_trade, true);
  assert.equal(out.mode, "auto");
  env.account.kill_switch = 1;
  await assert.rejects(
    setAutoTrade(env, USER, { auto_trade: true, confirm_live_auto: true }, NOW),
    (e) => e.status === 403);
});

test("sweep places active signal once, split TP1/runner at user lot size", async () => {
  const env = fakeEnv();
  const calls = [];
  const out = await runAutoTrades(env, { fetchImpl: fakeFetch(calls), now: NOW });
  assert.equal(out.placed, 1); // EURUSD only, WAIT skipped
  assert.equal(calls.length, 2); // TP1 leg + runner leg
  const legs = calls.map((c) => JSON.parse(c.options.body));
  assert.deepEqual(legs.map((l) => l.volume), [0.05, 0.05]); // user lot 0.10 split 50/50
  assert.deepEqual(legs.map((l) => l.takeProfit), [1.115, 1.13]);
  assert.ok(legs.every((l) => l.stopLoss === 1.09 && l.actionType === "ORDER_TYPE_BUY"));
  assert.equal(env.orders.length, 1);
  assert.ok(String(env.orders[0][10]).startsWith("auto:EURUSD:buy:"));

  const again = await runAutoTrades(env, { fetchImpl: fakeFetch(calls), now: NOW + 1800 });
  assert.equal(again.placed, 0); // 24h per-symbol cooldown
});
