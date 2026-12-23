import { requireDatabase } from "./http.js";
import { readSignalRow } from "./signals.js";
import { executeTrade } from "./metaapi.js";

// Auto-trade sweep, run on the Worker cron. For every user who turned
// auto-trade ON for their connected MT account (kill switch overrides, paid
// access required), place each active BUY/SELL signal once:
// - one auto order per symbol per 24h (signals persist across snapshots)
// - daily cap per user (auto_max_trades_day, default 5)
// - lot size = the user's set lot size, else the signal size
// - stop = signal stop (floored k*ATR + spread), TP1 1.5R / runner split
// Snapshot must be fresh (<= 2h) so stale signals never auto-trade.

const MAX_SNAPSHOT_AGE = 2 * 60 * 60;
const SYMBOL_COOLDOWN = 24 * 60 * 60;

export async function runAutoTrades(env, { fetchImpl = fetch, now = Date.now() / 1000 } = {}) {
  const db = requireDatabase(env);
  const scan = await readSignalRow(env, "scan");
  if (!scan || now - Number(scan.generated_at) > MAX_SNAPSHOT_AGE
      || !String(scan.data_source || "").startsWith("live")) {
    return { placed: 0, skipped: "no fresh snapshot" };
  }
  const row = await readSignalRow(env, "instructions");
  if (!row || Number(row.run_id) !== Number(scan.run_id)) {
    return { placed: 0, skipped: "snapshot updating" };
  }
  let instructions;
  try {
    instructions = JSON.parse(row.payload);
  } catch {
    return { placed: 0, skipped: "unreadable instructions" };
  }
  const active = (Array.isArray(instructions) ? instructions : instructions.instructions || [])
    .filter((i) => (i.action === "buy" || i.action === "sell") && i.stop && i.target && i.entry);
  if (!active.length) return { placed: 0, skipped: "no active signals" };

  const users = await db
    .prepare(`SELECT a.*, u.role FROM user_mt_accounts a JOIN users u ON u.id = a.user_id
              WHERE a.auto_trade = 1 AND a.kill_switch = 0`)
    .bind()
    .all();
  let placed = 0;
  const errors = [];
  for (const account of users.results || []) {
    const user = { id: account.user_id, role: account.role };
    if (account.role !== "admin") {
      const grant = await db
        .prepare(`SELECT 1 AS ok FROM access_grants
                  WHERE user_id = ? AND status = 'active' AND expires_at > ? LIMIT 1`)
        .bind(user.id, now)
        .first();
      if (!grant) continue; // paid access required, same as manual trades
    }
    const lotRow = await db
      .prepare("SELECT lot_size FROM user_trade_settings WHERE user_id = ?")
      .bind(user.id)
      .first();
    const dayStart = Math.floor(now / 86400) * 86400;
    const today = await db
      .prepare(`SELECT COUNT(*) AS n FROM mt_trade_orders
                WHERE user_id = ? AND signal_key IS NOT NULL AND created_at >= ?`)
      .bind(user.id, dayStart)
      .first();
    let remaining = Number(account.auto_max_trades_day || 5) - Number(today?.n || 0);
    for (const ins of active) {
      if (remaining <= 0) break;
      const recent = await db
        .prepare(`SELECT 1 AS ok FROM mt_trade_orders
                  WHERE user_id = ? AND symbol = ? AND signal_key IS NOT NULL AND created_at >= ?
                  LIMIT 1`)
        .bind(user.id, ins.symbol, now - SYMBOL_COOLDOWN)
        .first();
      if (recent) continue;
      const volume = lotRow ? Number(lotRow.lot_size) : Number(ins.lots);
      if (!volume || volume < 0.01) continue;
      try {
        await executeTrade(env, user, {
          symbol: ins.symbol,
          side: ins.action.toUpperCase(),
          volume,
          entry: ins.entry,
          stop_loss: ins.stop,
          take_profit: ins.target,
          runner: ins.runner || null,
          confirm_live: account.account_type === "live", // auto was confirmed at enable time
          signal_key: `auto:${ins.symbol}:${ins.action}:${Math.floor(now / SYMBOL_COOLDOWN)}`,
        }, fetchImpl, now);
        placed += 1;
        remaining -= 1;
      } catch (err) {
        errors.push(`${ins.symbol}: ${err.message}`.slice(0, 160));
      }
    }
  }
  return { placed, users: (users.results || []).length, errors };
}
