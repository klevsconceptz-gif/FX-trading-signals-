import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { listBrokers } from "../src/brokers.js";

// The browser code in static/app.js is not a module, so load its broker-list renderer from the file.
const appJs = fs.readFileSync(fileURLToPath(new URL("../../static/app.js", import.meta.url)), "utf8");
const from = appJs.indexOf("const BROKER_LOGOS");
const to = appJs.indexOf("async function loadBrokerList");
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const { renderBrokerList, BROKER_LOGOS } =
  new Function("esc", `${appJs.slice(from, to)}\nreturn { renderBrokerList, BROKER_LOGOS };`)(esc);
const LOGO_DIR = fileURLToPath(new URL("../../static/brokers/", import.meta.url));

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

test("every broker in the registry has a logo file that exists", () => {
  for (const b of listBrokers().brokers) {
    const file = BROKER_LOGOS[b.id];
    assert.ok(file, `no logo mapped for ${b.id}`);
    assert.ok(fs.existsSync(`${LOGO_DIR}${file}`), `missing ${file}`);
  }
});

test("each card shows its broker's logo, and an unknown broker shows none", () => {
  const data = listBrokers();
  const html = renderBrokerList(data);
  for (const b of data.brokers) {
    assert.match(html, new RegExp(`<img class="broker-logo" src="/static/brokers/${BROKER_LOGOS[b.id].replace(".", "\\.")}" alt="${esc(b.name).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")} logo"`));
  }
  const none = renderBrokerList({ ...data, brokers: [{ ...data.brokers[0], id: "not_a_broker" }] });
  assert.doesNotMatch(none, /class="broker-logo"/);
});
