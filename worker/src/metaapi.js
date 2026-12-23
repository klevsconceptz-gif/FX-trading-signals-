import { ApiError, requireDatabase } from "./http.js";
import { SYMBOLS } from "./universe.js";
import { validateLotSize } from "./tradeSettings.js";

// MetaApi bridge: each user connects their own MT4/MT5 broker account (any
// broker they already have). Orders are placed only after the user confirms
// each one (manual mode); there is no auto trading. The MT password is sent
// once to MetaApi provisioning and never stored. Trading funds never touch
// this app: users deposit/withdraw directly with their broker through the
// broker's approved payment methods. Access fees are separate (billing.js).
//
// Requires the METAAPI_TOKEN secret (wrangler secret put METAAPI_TOKEN).
// Optional METAAPI_REGION (default "new-york").

const PROVISIONING = "https://mt-provisioning-api-v1.agiliumtrade.agiliumtrade.ai";
const MAGIC = 260723; // identifies orders placed by this app on the MT account

function token(env) {
  const value = String(env?.METAAPI_TOKEN || "").trim();
  if (!value) {
    throw new ApiError(503, "broker connection is not set up yet — the operator has not added the MetaApi token");
  }
  return value;
}

function clientBase(env) {
  const region = String(env?.METAAPI_REGION || "new-york").trim() || "new-york";
  return `https://mt-client-api-v1.${region}.agiliumtrade.ai`;
}

async function metaFetch(env, url, options = {}, fetchImpl = fetch) {
  const res = await fetchImpl(url, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
      "auth-token": token(env),
      ...(options.headers || {}),
    },
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const detail = body?.message || body?.error || `MetaApi returned ${res.status}`;
    throw new ApiError(502, `broker connection failed: ${String(detail).slice(0, 200)}`);
  }
  return body;
}

export function validateConnect(body) {
  if (!body || typeof body !== "object") throw new ApiError(422, "send login, password, server and platform");
  const login = String(body.login || "").trim();
  const password = String(body.password || "");
  const server = String(body.server || "").trim();
  const platform = String(body.platform || "").trim().toLowerCase();
  const accountType = String(body.account_type || "demo").trim().toLowerCase();
  if (!/^\d{1,20}$/.test(login)) throw new ApiError(422, "MT login must be the numeric account number");
  if (!password) throw new ApiError(422, "MT password is required to connect (it is not stored)");
  if (!server || server.length > 80) throw new ApiError(422, "broker server name is required (e.g. Exness-MT5Real)");
  if (!["mt4", "mt5"].includes(platform)) throw new ApiError(422, "platform must be mt4 or mt5");
  if (!["demo", "live"].includes(accountType)) throw new ApiError(422, "account_type must be demo or live");
  return { login, password, server, platform, accountType };
}

function publicAccount(row) {
  if (!row) return { connected: false };
  return {
    connected: true,
    login: row.login,
    server: row.server,
    platform: row.platform,
    account_type: row.account_type,
    kill_switch: Boolean(row.kill_switch),
    mode: "manual-confirm",
  };
}

export async function getMtAccount(env, user) {
  const row = await requireDatabase(env)
    .prepare("SELECT * FROM user_mt_accounts WHERE user_id = ?")
    .bind(user.id)
    .first();
  return publicAccount(row);
}

export async function connectMtAccount(env, user, body, fetchImpl = fetch, now = Date.now() / 1000) {
  const { login, password, server, platform, accountType } = validateConnect(body);
  const created = await metaFetch(env, `${PROVISIONING}/users/current/accounts`, {
    method: "POST",
    headers: { "transaction-id": crypto.randomUUID().replaceAll("-", "") },
    body: JSON.stringify({
      name: `klevs-fx-user-${user.id}`,
      login,
      password,
      server,
      platform,
      magic: MAGIC,
      type: "cloud-g2",
    }),
  }, fetchImpl);
  const accountId = created?.id || created?._id;
  if (!accountId) throw new ApiError(502, "broker connection failed: MetaApi did not return an account id");
  await metaFetch(env, `${PROVISIONING}/users/current/accounts/${accountId}/deploy`, { method: "POST" }, fetchImpl);
  const db = requireDatabase(env);
  await db
    .prepare(`INSERT INTO user_mt_accounts
                (user_id, metaapi_account_id, login, server, platform, account_type, kill_switch, created_at, updated_at)
              VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?)
              ON CONFLICT(user_id) DO UPDATE SET
                metaapi_account_id = excluded.metaapi_account_id, login = excluded.login,
                server = excluded.server, platform = excluded.platform,
                account_type = excluded.account_type, kill_switch = 0, updated_at = excluded.updated_at`)
    .bind(user.id, accountId, login, server, platform, accountType, now, now)
    .run();
  return getMtAccount(env, user);
}

export async function disconnectMtAccount(env, user, fetchImpl = fetch) {
  const db = requireDatabase(env);
  const row = await db.prepare("SELECT * FROM user_mt_accounts WHERE user_id = ?").bind(user.id).first();
  if (!row) return { connected: false };
  // Best effort: stop billing for the deployed account, then forget it locally.
  await metaFetch(env, `${PROVISIONING}/users/current/accounts/${row.metaapi_account_id}/undeploy`,
    { method: "POST" }, fetchImpl).catch(() => {});
  await db.prepare("DELETE FROM user_mt_accounts WHERE user_id = ?").bind(user.id).run();
  return { connected: false };
}

export async function setKillSwitch(env, user, body, now = Date.now() / 1000) {
  if (!body || typeof body.kill_switch !== "boolean") {
    throw new ApiError(422, "send kill_switch: true to stop all order placement, false to allow it");
  }
  const db = requireDatabase(env);
  const row = await db.prepare("SELECT * FROM user_mt_accounts WHERE user_id = ?").bind(user.id).first();
  if (!row) throw new ApiError(422, "no broker account connected");
  await db.prepare("UPDATE user_mt_accounts SET kill_switch = ?, updated_at = ? WHERE user_id = ?")
    .bind(body.kill_switch ? 1 : 0, now, user.id).run();
  return getMtAccount(env, user);
}

export function validateTrade(body) {
  if (!body || typeof body !== "object") throw new ApiError(422, "send symbol, side and volume");
  const symbol = String(body.symbol || "").trim().toUpperCase();
  const side = String(body.side || "").trim().toUpperCase();
  if (!SYMBOLS.has(symbol)) throw new ApiError(422, `unknown symbol ${symbol || "(empty)"}`);
  if (!["BUY", "SELL"].includes(side)) throw new ApiError(422, "side must be BUY or SELL");
  const volume = validateLotSize(body.volume);
  if (volume === null) throw new ApiError(422, "volume (lot size) is required");
  const stopLoss = body.stop_loss == null ? null : Number(body.stop_loss);
  const takeProfit = body.take_profit == null ? null : Number(body.take_profit);
  const entry = body.entry == null ? null : Number(body.entry);
  for (const [name, value] of [["stop_loss", stopLoss], ["take_profit", takeProfit], ["entry", entry]]) {
    if (value !== null && (!Number.isFinite(value) || value <= 0)) {
      throw new ApiError(422, `${name} must be a positive price`);
    }
  }
  if (entry !== null && stopLoss !== null && (side === "BUY" ? stopLoss >= entry : stopLoss <= entry)) {
    throw new ApiError(422, "stop loss is on the wrong side of entry");
  }
  if (entry !== null && takeProfit !== null && (side === "BUY" ? takeProfit <= entry : takeProfit >= entry)) {
    throw new ApiError(422, "take profit is on the wrong side of entry");
  }
  return { symbol, side, volume, stopLoss, takeProfit };
}

/** Place one market order on the user's own MT account, after their confirm. */
export async function executeTrade(env, user, body, fetchImpl = fetch, now = Date.now() / 1000) {
  const trade = validateTrade(body);
  const db = requireDatabase(env);
  const row = await db.prepare("SELECT * FROM user_mt_accounts WHERE user_id = ?").bind(user.id).first();
  if (!row) throw new ApiError(422, "connect your MT4/MT5 broker account first");
  if (row.kill_switch) throw new ApiError(403, "kill switch is on — order placement is stopped");
  if (row.account_type === "live" && body.confirm_live !== true) {
    throw new ApiError(422, "this is a live account: confirm the live order explicitly");
  }
  const payload = {
    actionType: trade.side === "BUY" ? "ORDER_TYPE_BUY" : "ORDER_TYPE_SELL",
    symbol: trade.symbol,
    volume: trade.volume,
    comment: "klevs FX signal",
  };
  if (trade.stopLoss !== null) payload.stopLoss = trade.stopLoss;
  if (trade.takeProfit !== null) payload.takeProfit = trade.takeProfit;

  let status = "sent";
  let orderId = null;
  let detail = null;
  try {
    const result = await metaFetch(
      env,
      `${clientBase(env)}/users/current/accounts/${row.metaapi_account_id}/trade`,
      { method: "POST", body: JSON.stringify(payload) },
      fetchImpl,
    );
    orderId = result?.orderId || result?.positionId || null;
    detail = result?.stringCode || result?.description || null;
    if (detail && detail !== "TRADE_RETCODE_DONE") status = "rejected";
  } catch (err) {
    status = "failed";
    detail = err.message;
    await recordOrder(db, user, trade, status, orderId, detail, now);
    throw err;
  }
  await recordOrder(db, user, trade, status, orderId, detail, now);
  return { status, order_id: orderId, detail, ...trade, account_type: row.account_type };
}

async function recordOrder(db, user, trade, status, orderId, detail, now) {
  await db
    .prepare(`INSERT INTO mt_trade_orders
                (user_id, symbol, side, volume, stop_loss, take_profit, status, broker_order_id, detail, created_at)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .bind(user.id, trade.symbol, trade.side, trade.volume, trade.stopLoss, trade.takeProfit,
      status, orderId ? String(orderId) : null, detail ? String(detail).slice(0, 300) : null, now)
    .run();
}
