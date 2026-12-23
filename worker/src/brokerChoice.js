import { ApiError, requireDatabase } from "./http.js";
import { BROKERS } from "./brokers.js";

// A user's chosen broker, for the signals. Choosing one stores a preference only. Orders go
// only to the user's own connected MT4/MT5 account (worker/src/metaapi.js), one confirmed
// trade at a time; automatic trading is not available.
export const AUTO_TRADE_REASON =
  "Automatic trading is not available. Connect your MT4/MT5 account below to place each trade manually after confirming it.";

/** Returns the broker id if it is in the broker list, or null to clear the choice. Throws 422. */
export function validateBrokerId(value) {
  if (value === null) return null;
  if (typeof value !== "string") {
    throw new ApiError(422, "broker_id must be a broker id from the list, or null");
  }
  const found = BROKERS.find((b) => b.id === value);
  if (!found) throw new ApiError(422, "unknown broker_id");
  return found.id;
}

function describeChoice(brokerId) {
  const broker = brokerId ? BROKERS.find((b) => b.id === brokerId) : null;
  if (!broker) {
    return { broker_id: null, broker_name: null, features: null, auto_trade: { available: false, reason: AUTO_TRADE_REASON } };
  }
  return {
    broker_id: broker.id,
    broker_name: broker.name,
    features: {
      api_available: broker.api.available,            // true, false, or null (not confirmed)
      api_type: broker.api.type,
      paper_available: broker.paper,                  // true, false, or null (not confirmed)
      instruments: broker.instruments,                // per instrument: true, false, or null
    },
    auto_trade: { available: false, reason: AUTO_TRADE_REASON },
  };
}

export async function getBrokerChoice(env, user) {
  const row = await requireDatabase(env)
    .prepare("SELECT broker_id FROM user_broker_settings WHERE user_id = ?")
    .bind(user.id)
    .first();
  return describeChoice(row ? row.broker_id : null);
}

export async function updateBrokerChoice(env, user, body, now = Date.now() / 1000) {
  if (!body || typeof body !== "object" || !Object.hasOwn(body, "broker_id")) {
    throw new ApiError(422, "send broker_id: a broker id from the list, or null");
  }
  const brokerId = validateBrokerId(body.broker_id);
  const db = requireDatabase(env);
  if (brokerId === null) {
    await db.prepare("DELETE FROM user_broker_settings WHERE user_id = ?").bind(user.id).run();
  } else {
    await db
      .prepare(`INSERT INTO user_broker_settings (user_id, broker_id, updated_at) VALUES (?, ?, ?)
                ON CONFLICT(user_id) DO UPDATE SET broker_id = excluded.broker_id, updated_at = excluded.updated_at`)
      .bind(user.id, brokerId, now)
      .run();
  }
  return getBrokerChoice(env, user);
}
