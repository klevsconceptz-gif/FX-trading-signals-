import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";
import { BROKERS, bestFit, listBrokers, parseCriteria } from "../src/brokers.js";

const ids = (r) => r.matches.map((m) => m.id);
const excludedFor = (r, id) => r.excluded.find((e) => e.id === id);

test("every broker has sources and a true, false or null answer for each instrument and deposit method", () => {
  for (const b of BROKERS) {
    assert.ok(b.sources.length > 0, `${b.id} needs a source`);
    for (const v of [...Object.values(b.instruments), ...Object.values(b.deposits)]) {
      assert.ok(v === true || v === false || v === null, b.id);
    }
    assert.ok("us" in b.serves && "non_us" in b.serves, `${b.id} needs residence rules`);
  }
});

test("US spot gold: only Interactive Brokers qualifies", () => {
  assert.deepEqual(ids(bestFit({ instrument: "gold_spot_us" })), ["ibkr"]);
});

test("gold futures: IBKR and tastytrade qualify; Tradovate is excluded because its gold contract is unconfirmed", () => {
  const r = bestFit({ instrument: "gold_futures" });
  assert.deepEqual(ids(r).sort(), ["ibkr", "tastytrade"]);
  assert.match(excludedFor(r, "tradovate").reasons[0], /not confirmed/);
});

test("spot FX without a residence: US and non-US brokers that are confirmed appear; unconfirmed ones do not", () => {
  const r = bestFit({ instrument: "fx_spot" });
  assert.deepEqual(ids(r).sort(), ["fp_markets", "ig", "oanda_us", "pepperstone", "tastyfx"].sort());
  assert.match(excludedFor(r, "ibkr").reasons[0], /not confirmed/);
  assert.match(excludedFor(r, "saxo").reasons[0], /not confirmed/);
  assert.ok(r.notes.some((n) => /residence/i.test(n)));
});

test("a US resident sees only US brokers, and non-US brokers say why they are out", () => {
  const r = bestFit({ instrument: "fx_spot", residence: "us" });
  assert.deepEqual(ids(r).sort(), ["oanda_us", "tastyfx"]);
  assert.match(excludedFor(r, "pepperstone").reasons[0], /does not accept US residents/);
  assert.equal(r.notes.length, 0);
});

test("a US resident asking for a spot gold CFD gets no match, with reasons", () => {
  const r = bestFit({ instrument: "gold_cfd", residence: "us" });
  assert.deepEqual(ids(r), []);
  assert.ok(r.excluded.every((e) => e.reasons.length > 0));
});

test("a non-US resident sees non-US brokers for a gold CFD", () => {
  const r = bestFit({ instrument: "gold_cfd", residence: "non_us" });
  assert.deepEqual(ids(r).sort(), ["ig", "saxo"]);
});

test("a non-US resident is not shown US-only brokers that have no confirmed non-US eligibility", () => {
  const r = bestFit({ instrument: "gold_spot_us", residence: "non_us" });
  assert.deepEqual(ids(r), []);
  assert.match(excludedFor(r, "ibkr").reasons[0], /eligibility for your country is not confirmed/);
});

test("crypto deposit: non-US brokers that take crypto qualify; IG does not; unconfirmed ones are excluded", () => {
  const r = bestFit({ instrument: "fx_spot", residence: "non_us", deposit: "crypto" });
  assert.deepEqual(ids(r).sort(), ["fp_markets", "pepperstone"]);
  assert.match(excludedFor(r, "ig").reasons[0], /does not take crypto deposits/);
  for (const m of r.matches) assert.ok(m.caveats.some((c) => /Crypto deposits depend on your country/.test(c)));
});

test("crypto deposit for a US resident: no US broker offers spot FX with crypto, and the refusals say why", () => {
  const r = bestFit({ instrument: "fx_spot", residence: "us", deposit: "crypto" });
  assert.deepEqual(ids(r), []);
  assert.match(excludedFor(r, "tastyfx").reasons[0], /does not take crypto deposits/);
  assert.match(excludedFor(r, "oanda_us").reasons[0], /does not take crypto deposits/);
  assert.match(excludedFor(r, "ibkr").reasons[0], /no FX|currency pairs|Spot currency/);
});

test("crypto deposit for US gold ETFs: IBKR, tastytrade and Alpaca are listed, each with its own crypto limits", () => {
  const r = bestFit({ instrument: "gold_etf", residence: "us", deposit: "crypto" });
  assert.deepEqual(ids(r).sort(), ["alpaca", "ibkr", "tastytrade"]);
  const ibkr = r.matches.find((m) => m.id === "ibkr");
  assert.ok(ibkr.caveats.some((c) => /Stablecoins only/.test(c)));
  const tt = r.matches.find((m) => m.id === "tastytrade");
  assert.ok(tt.caveats.some((c) => /individual crypto-enabled accounts/.test(c)));
  const alp = r.matches.find((m) => m.id === "alpaca");
  assert.ok(alp.caveats.some((c) => /USDC/.test(c)));
});

test("an unconfirmed crypto answer is listed with a 'not confirmed' caveat, never counted as yes", () => {
  const unknown = [{
    id: "x", name: "X broker", serves: { us: true, non_us: true },
    instruments: { fx_spot: true }, api: { available: true, type: "t", sandbox: null }, paper: null,
    api_min_balance_usd: null, deposits: { crypto: null, card: true, bank: true }, funds_protection: "f",
    metals_note: null, sources: ["https://example.test/x"], deposit_notes: {},
  }];
  const r = bestFit({ instrument: "fx_spot", residence: "us", deposit: "crypto" }, unknown);
  assert.deepEqual(r.matches.map((m) => m.id), ["x"]);
  assert.ok(!r.matches[0].reasons.some((x) => /accepts crypto/.test(x)));
  assert.ok(r.matches[0].caveats.some((c) => /Crypto deposit: not confirmed/.test(c)));
});

test("every broker's crypto answer is confirmed (true or false), and a true answer says what it covers", () => {
  for (const b of BROKERS) {
    assert.ok(b.deposits.crypto === true || b.deposits.crypto === false, `${b.id} crypto is not confirmed`);
    if (b.deposits.crypto === true) {
      assert.ok(b.deposit_notes && b.deposit_notes.crypto, `${b.id} needs a note on what crypto it takes`);
    }
    if (b.deposits.crypto === false) {
      assert.ok(b.sources.length > 0, `${b.id} needs a source for the crypto refusal`);
    }
  }
});

test("a card or bank requirement excludes brokers where that method is unconfirmed", () => {
  const card = bestFit({ instrument: "gold_futures", residence: "us", deposit: "card" });
  assert.deepEqual(ids(card), ["ibkr"]);
  assert.match(excludedFor(card, "tradovate").reasons[0], /card deposits: not confirmed|offers gold futures|not confirmed/);
  assert.match(excludedFor(card, "tastytrade").reasons[0], /not confirmed/);

  const bank = bestFit({ instrument: "gold_etf", residence: "us", deposit: "bank" });
  assert.deepEqual(ids(bank).sort(), ["alpaca", "ibkr", "tastytrade"]);
});

test("API required: brokers without a confirmed API are excluded", () => {
  const r = bestFit({ instrument: "fx_spot", residence: "non_us", api: true });
  assert.ok(!ids(r).includes("pepperstone"));
  assert.match(excludedFor(r, "pepperstone").reasons[0], /API access: not confirmed/);
});

test("paper trading required: brokers without a confirmed paper account are excluded", () => {
  const r = bestFit({ instrument: "fx_spot", residence: "us", paper: true });
  assert.deepEqual(ids(r), ["oanda_us"]);
  assert.match(excludedFor(r, "tastyfx").reasons[0], /paper or demo account: not confirmed/);
});

test("a small budget excludes Tradovate for API access, which needs a $1,000 live balance", () => {
  const r = bestFit({ instrument: "gold_futures", residence: "us", api: true, budget_usd: 500 });
  assert.ok(!ids(r).includes("tradovate"));
});

test("matches are ranked by score, and every match explains itself", () => {
  const r = bestFit({ instrument: "gold_etf", residence: "us", api: true, paper: true });
  for (let i = 1; i < r.matches.length; i++) assert.ok(r.matches[i - 1].score >= r.matches[i].score);
  for (const m of r.matches) {
    assert.ok(m.reasons.length > 0);
    assert.ok(m.sources.length > 0);
  }
});

test("every response carries the information-only disclaimer with the USD note", () => {
  const d = bestFit({ instrument: "fx_spot" }).disclaimer;
  assert.match(d, /Information only/);
  assert.match(d, /USD/);
  assert.match(listBrokers().disclaimer, /Information only/);
});

test("unknown instrument, residence or deposit method is refused", () => {
  assert.throws(() => bestFit({ instrument: "crypto" }), /unknown instrument/);
  assert.throws(() => bestFit({ instrument: "fx_spot", residence: "mars" }), /unknown residence/);
  assert.throws(() => bestFit({ instrument: "fx_spot", deposit: "cash" }), /unknown deposit/);
});

test("parseCriteria accepts the new fields and refuses bad input", () => {
  const ok = parseCriteria(new URLSearchParams("instrument=gold_futures&residence=us&deposit=bank&api=1&paper=0&budget_usd=2500"));
  assert.deepEqual(ok, { instrument: "gold_futures", residence: "us", deposit: "bank", api: true, paper: false, budget_usd: 2500 });
  assert.throws(() => parseCriteria(new URLSearchParams("instrument=nope")), /instrument must be/);
  assert.throws(() => parseCriteria(new URLSearchParams("instrument=fx_spot&residence=mars")), /residence must be/);
  assert.throws(() => parseCriteria(new URLSearchParams("instrument=fx_spot&deposit=cash")), /deposit must be/);
  assert.throws(() => parseCriteria(new URLSearchParams("instrument=fx_spot&api=yes")), /must be 1 or 0/);
  assert.throws(() => parseCriteria(new URLSearchParams("instrument=fx_spot&budget_usd=-5")), /budget_usd/);
});

test("GET /api/brokers lists the registry without any login", async () => {
  const res = await worker.fetch(new Request("https://example.test/api/brokers"), {});
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.brokers.length, BROKERS.length);
  assert.ok(body.deposits.crypto);
  assert.equal(res.headers.get("cache-control"), "public, max-age=600");
});

test("GET /api/brokers/best-fit returns matches and rejects bad input with 400", async () => {
  const ok = await worker.fetch(new Request("https://example.test/api/brokers/best-fit?instrument=gold_spot_us&residence=us"), {});
  assert.equal(ok.status, 200);
  const body = await ok.json();
  assert.deepEqual(body.matches.map((m) => m.id), ["ibkr"]);

  assert.equal(ok.headers.get("cache-control"), "public, max-age=300");

  const bad = await worker.fetch(new Request("https://example.test/api/brokers/best-fit?instrument=fx_spot&residence=mars"), {});
  assert.equal(bad.status, 400);
  assert.equal(bad.headers.get("cache-control"), "no-store");
});
