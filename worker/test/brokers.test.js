import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";
import { BROKERS, bestFit, listBrokers, parseCriteria } from "../src/brokers.js";

const ids = (r) => r.matches.map((m) => m.id);
const excludedIds = (r) => r.excluded.map((e) => e.id);

test("every broker has a source and a boolean or null for each instrument", () => {
  for (const b of BROKERS) {
    assert.ok(b.sources.length > 0, `${b.id} needs a source`);
    for (const v of Object.values(b.instruments)) assert.ok(v === true || v === false || v === null, b.id);
  }
});

test("US spot gold: only Interactive Brokers qualifies among the listed brokers", () => {
  const r = bestFit({ instrument: "gold_spot_us" });
  assert.deepEqual(ids(r), ["ibkr"]);
});

test("gold futures: IBKR and tastytrade qualify; Tradovate is excluded as not confirmed", () => {
  const r = bestFit({ instrument: "gold_futures" });
  assert.deepEqual(ids(r).sort(), ["ibkr", "tastytrade"]);
  assert.ok(excludedIds(r).includes("tradovate"));
  const t = r.excluded.find((e) => e.id === "tradovate");
  assert.match(t.reasons[0], /not confirmed/);
});

test("spot FX pairs: OANDA US qualifies; IBKR is not confirmed for US forex", () => {
  const r = bestFit({ instrument: "fx_spot" });
  assert.deepEqual(ids(r), ["oanda_us"]);
  const ib = r.excluded.find((e) => e.id === "ibkr");
  assert.match(ib.reasons[0], /not confirmed/);
});

test("gold ETF: Alpaca, IBKR and tastytrade can hold it", () => {
  const r = bestFit({ instrument: "gold_etf" });
  assert.deepEqual(ids(r).sort(), ["alpaca", "ibkr", "tastytrade"]);
});

test("API required: brokers without an API are excluded", () => {
  const r = bestFit({ instrument: "gold_etf", api: true });
  assert.ok(ids(r).every((id) => BROKERS.find((b) => b.id === id).api.available));
});

test("a small budget excludes Tradovate, whose API needs a $1,000 live balance", () => {
  const r = bestFit({ instrument: "gold_futures", api: true, budget_usd: 500 });
  assert.ok(!ids(r).includes("tradovate"));
  assert.equal(r.excluded.length >= 1, true);
});

test("a $1,000 budget still excludes Tradovate for gold futures, because its gold contract is unconfirmed", () => {
  const r = bestFit({ instrument: "gold_futures", api: true, budget_usd: 1000 });
  assert.ok(!ids(r).includes("tradovate"));
});

test("paper trading requirement keeps only brokers with a paper or demo account", () => {
  const r = bestFit({ instrument: "fx_spot", paper: true });
  assert.ok(ids(r).every((id) => BROKERS.find((b) => b.id === id).paper));
});

test("matches are ranked by score, and every match explains itself", () => {
  const r = bestFit({ instrument: "gold_etf", api: true, paper: true });
  for (let i = 1; i < r.matches.length; i++) assert.ok(r.matches[i - 1].score >= r.matches[i].score);
  for (const m of r.matches) {
    assert.ok(m.reasons.length > 0);
    assert.ok(m.sources.length > 0);
  }
});

test("every response carries the information-only disclaimer", () => {
  assert.match(bestFit({ instrument: "fx_spot" }).disclaimer, /Information only/);
  assert.match(listBrokers().disclaimer, /Information only/);
});

test("unknown instrument is refused", () => {
  assert.throws(() => bestFit({ instrument: "crypto" }), /unknown instrument/);
});

test("parseCriteria accepts flags and budget, refuses bad input", () => {
  const ok = parseCriteria(new URLSearchParams("instrument=gold_futures&api=1&paper=0&budget_usd=2500"));
  assert.deepEqual(ok, { instrument: "gold_futures", api: true, paper: false, budget_usd: 2500 });
  assert.throws(() => parseCriteria(new URLSearchParams("instrument=nope")), /instrument must be/);
  assert.throws(() => parseCriteria(new URLSearchParams("instrument=fx_spot&api=yes")), /must be 1 or 0/);
  assert.throws(() => parseCriteria(new URLSearchParams("instrument=fx_spot&budget_usd=-5")), /budget_usd/);
});

test("GET /api/brokers lists the registry without any login", async () => {
  const res = await worker.fetch(new Request("https://example.test/api/brokers"), {});
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.brokers.length, BROKERS.length);
});

test("GET /api/brokers/best-fit returns matches and rejects bad input with 400", async () => {
  const ok = await worker.fetch(new Request("https://example.test/api/brokers/best-fit?instrument=gold_spot_us"), {});
  assert.equal(ok.status, 200);
  const body = await ok.json();
  assert.deepEqual(body.matches.map((m) => m.id), ["ibkr"]);

  const bad = await worker.fetch(new Request("https://example.test/api/brokers/best-fit?instrument=nope"), {});
  assert.equal(bad.status, 400);
});
