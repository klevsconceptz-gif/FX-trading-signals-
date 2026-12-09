import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { listBrokers } from "../src/brokers.js";

// The browser code in static/app.js is not a module, so load its broker-list renderer from the file.
const appJs = fs.readFileSync(fileURLToPath(new URL("../../static/app.js", import.meta.url)), "utf8");
const from = appJs.indexOf("const brokerFact");
const to = appJs.indexOf("async function loadBrokerList");
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const renderBrokerList = new Function("esc", `${appJs.slice(from, to)}\nreturn renderBrokerList;`)(esc);

test("every broker in the registry gets one card", () => {
  const html = renderBrokerList(listBrokers());
  assert.equal((html.match(/class="broker-card"/g) || []).length, listBrokers().brokers.length);
});

test("an unconfirmed crypto deposit reads 'crypto deposit not confirmed' and is never shown as yes", () => {
  const data = listBrokers();
  const broker = { ...data.brokers[0], deposits: { crypto: null, card: true, bank: true } };
  const html = renderBrokerList({ ...data, brokers: [broker] });
  assert.match(html, /<span class="fact fact-unk">crypto deposit not confirmed<\/span>/);
  assert.doesNotMatch(html, /crypto deposit: Yes/i);
});

test("a null fact is labelled 'not confirmed' and styled as unknown, not as yes", () => {
  const data = listBrokers();
  const broker = { ...data.brokers[0], paper: null };
  const html = renderBrokerList({ ...data, brokers: [broker] });
  assert.match(html, /<span class="fact fact-unk">Paper or demo: not confirmed<\/span>/);
});

test("broker text from the data is escaped", () => {
  const data = listBrokers();
  const broker = { ...data.brokers[0], name: "<img src=x onerror=alert(1)>" };
  const html = renderBrokerList({ ...data, brokers: [broker] });
  assert.doesNotMatch(html, /<img src=x/);
  assert.match(html, /&lt;img src=x/);
});
