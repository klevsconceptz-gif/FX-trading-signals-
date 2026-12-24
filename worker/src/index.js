import {
  accessStatus,
  currentUser,
  forgotPassword,
  issueSession,
  loginAccount,
  passwordPolicyResponse,
  registerAccount,
  resetPassword,
  revokeSession,
} from "./auth.js";
import {
  ACCESS_DAYS,
  adminListPayments,
  adminListUsers,
  confirmPayment,
  createPayment,
  getMe,
  grantAccess,
  listAdminAudit,
  listMyPayments,
  paymentOptions,
  paymentSettings,
  rejectPayment,
  adminResetPassword,
  revokeAccess,
  submitPaymentReference,
  updatePaymentSettings,
} from "./billing.js";
import {
  adminCancelPayment,
  adminCreatePayment,
  adminCreateUser,
  adminDeleteGrant,
  adminDeletePayment,
  adminDeleteUser,
  adminGetPayment,
  adminGetUser,
  adminListGrants,
  adminRevokeGrant,
  adminUpdateGrant,
  adminUpdateUser,
} from "./admin.js";
import {
  ApiError,
  errorResponse,
  jsonResponse,
  parseJson,
  positiveInteger,
  requireDatabase,
  requireKV,
} from "./http.js";
import { SYMBOLS, UNIVERSE } from "./universe.js";
import { signalHealth, signalResponse } from "./signals.js";
import { adminOverview } from "./overview.js";
import { postSignalUpdates, telegramRequestAuthorized, telegramConfigured } from "./telegram.js";
import { backtestResponse, listBacktests } from "./backtest.js";
import { getTradeSettings, updateTradeSettings } from "./tradeSettings.js";
import { getBrokerChoice, updateBrokerChoice } from "./brokerChoice.js";
import { bestFit, listBrokers, parseCriteria } from "./brokers.js";
import { connectMtAccount, disconnectMtAccount, executeTrade, getMtAccount, setAutoTrade, setKillSwitch } from "./metaapi.js";
import { runAutoTrades } from "./autoTrade.js";
import { listEmailSubscribers, subscribeEmail, unsubscribeEmail } from "./emailAlerts.js";

const APP_NAME = "klevs FX trading App";
const VERSION = "1.0.0";

async function authenticated(env, request) {
  const user = await currentUser(env, request);
  if (!user) throw new ApiError(401, "log in to continue");
  return user;
}

async function requirePaidAccess(env, request) {
  const user = await authenticated(env, request);
  const access = await accessStatus(env, user);
  if (!access.active) {
    throw new ApiError(403, "payment required — complete payment to unlock the bot");
  }
  return { user, access };
}

async function requireAdmin(env, request) {
  const user = await authenticated(env, request);
  if (user.role !== "admin") throw new ApiError(403, "admin only");
  return user;
}

function boolQuery(value) {
  return ["1", "true", "yes", "on"].includes(String(value || "").toLowerCase());
}

async function handleApi(request, env) {
  const url = new URL(request.url);
  const path = url.pathname;
  const method = request.method.toUpperCase();

  if (path === "/api/alerts/subscribe" && method === "POST") {
    return jsonResponse(await subscribeEmail(env, await parseJson(request)));
  }
  if (path === "/api/alerts/unsubscribe" && method === "POST") {
    return jsonResponse(await unsubscribeEmail(env, await parseJson(request)));
  }
  if (path === "/api/admin/alert-subscribers" && method === "GET") {
    await requireAdmin(env, request);
    return jsonResponse(await listEmailSubscribers(env));
  }
  if (path === "/api/health" && method === "GET") {
    const db = requireDatabase(env);
    requireKV(env);
    await db.prepare("SELECT 1 AS ok").first();
    const signals = await signalHealth(env);
    return jsonResponse({
      status: signals.state === "fresh" ? "ok" : "degraded",
      app: APP_NAME,
      version: VERSION,
      data_source: signals.data_source || "no signal snapshot published yet",
      universe_size: UNIVERSE.length,
      signals,
      config: {
        persistence: "Cloudflare D1",
        session_cache: "Cloudflare KV",
        signal_source: "scheduled snapshot in D1",
      },
    });
  }

  if (path === "/api/internal/telegram/post" && method === "POST") {
    // Called by the publish job after a successful publish. Needs TELEGRAM_POST_SECRET.
    if (!telegramRequestAuthorized(request, env)) throw new ApiError(401, "unauthorized");
    if (!telegramConfigured(env)) throw new ApiError(503, "Telegram is not configured on the Worker");
    return jsonResponse(await postSignalUpdates(env));
  }

  if (path === "/api/auth/password-policy" && method === "GET") {
    return jsonResponse(passwordPolicyResponse());
  }
  if (path === "/api/register" && method === "POST") {
    const body = await parseJson(request);
    return jsonResponse(await registerAccount(env, body));
  }
  if (path === "/api/auth/login" && method === "POST") {
    const body = await parseJson(request);
    return jsonResponse(await loginAccount(env, body));
  }
  if (path === "/api/auth/logout" && method === "POST") {
    await revokeSession(env, request);
    return jsonResponse({ ok: true });
  }
  if (path === "/api/auth/forgot" && method === "POST") {
    return jsonResponse(await forgotPassword(env, await parseJson(request)));
  }
  if (path === "/api/auth/reset" && method === "POST") {
    return jsonResponse(await resetPassword(env, await parseJson(request)));
  }

  if (path === "/api/me" && method === "GET") {
    const user = await authenticated(env, request);
    const access = await accessStatus(env, user);
    return jsonResponse(await getMe(env, user, access));
  }
  if (path === "/api/payment-options" && method === "GET") {
    await authenticated(env, request);
    return jsonResponse(await paymentOptions(env));
  }
  if (path === "/api/payments" && method === "POST") {
    const user = await authenticated(env, request);
    return jsonResponse(await createPayment(env, user.id, await parseJson(request)));
  }
  if (path === "/api/payments" && method === "GET") {
    const user = await authenticated(env, request);
    return jsonResponse(await listMyPayments(env, user.id));
  }
  const referenceMatch = /^\/api\/payments\/(\d+)\/reference$/.exec(path);
  if (referenceMatch && method === "POST") {
    const user = await authenticated(env, request);
    const paymentId = positiveInteger(referenceMatch[1], "payment_id");
    return jsonResponse(await submitPaymentReference(env, user.id, paymentId, await parseJson(request)));
  }

  if (path === "/api/admin/payments" && method === "GET") {
    await requireAdmin(env, request);
    return jsonResponse(await adminListPayments(env, url.searchParams.get("status") || ""));
  }
  const paymentDecisionMatch = /^\/api\/admin\/payments\/(\d+)\/(confirm|reject)$/.exec(path);
  if (paymentDecisionMatch && method === "POST") {
    const admin = await requireAdmin(env, request);
    const paymentId = positiveInteger(paymentDecisionMatch[1], "payment_id");
    const body = await parseJson(request);
    if (paymentDecisionMatch[2] === "confirm") {
      const note = typeof body.note === "string" ? body.note : "";
      if (note.length > 300) throw new ApiError(422, "note must be 300 characters or fewer");
      return jsonResponse(await confirmPayment(env, paymentId, admin.username, note));
    }
    return jsonResponse(await rejectPayment(env, paymentId, admin.username, body.note));
  }
  if (path === "/api/admin/users" && method === "GET") {
    await requireAdmin(env, request);
    return jsonResponse(await adminListUsers(env));
  }
  const accessMatch = /^\/api\/admin\/users\/(\d+)\/(grant|revoke)$/.exec(path);
  if (accessMatch && method === "POST") {
    const admin = await requireAdmin(env, request);
    const userId = positiveInteger(accessMatch[1], "user_id");
    const body = await parseJson(request);
    if (accessMatch[2] === "grant") return jsonResponse(await grantAccess(env, userId, admin.username, body));
    return jsonResponse(await revokeAccess(env, userId, admin.username, body));
  }
  const resetPasswordMatch = /^\/api\/admin\/users\/(\d+)\/reset-password$/.exec(path);
  if (resetPasswordMatch && method === "POST") {
    const admin = await requireAdmin(env, request);
    const userId = positiveInteger(resetPasswordMatch[1], "user_id");
    return jsonResponse(await adminResetPassword(env, userId, admin.username, await parseJson(request)));
  }
  if (path === "/api/admin/payment-settings" && method === "GET") {
    await requireAdmin(env, request);
    return jsonResponse(await paymentSettings(env));
  }
  if (path === "/api/admin/payment-settings" && method === "PUT") {
    const admin = await requireAdmin(env, request);
    return jsonResponse(await updatePaymentSettings(env, admin.username, await parseJson(request)));
  }
  if (path === "/api/admin/overview" && method === "GET") {
    await requireAdmin(env, request);
    return jsonResponse(await adminOverview(env));
  }
  if (path === "/api/admin/audit-log" && method === "GET") {
    await requireAdmin(env, request);
    return jsonResponse(await listAdminAudit(env, url.searchParams.get("limit") || "100"));
  }

  // Accounts: create, read, update, disable/enable (PATCH), delete (only without payment or access records).
  if (path === "/api/admin/users" && method === "POST") {
    const admin = await requireAdmin(env, request);
    return jsonResponse(await adminCreateUser(env, admin.username, await parseJson(request)));
  }
  const userMatch = /^\/api\/admin\/users\/(\d+)$/.exec(path);
  if (userMatch && ["GET", "PATCH", "DELETE"].includes(method)) {
    const admin = await requireAdmin(env, request);
    const userId = positiveInteger(userMatch[1], "user_id");
    if (method === "GET") return jsonResponse(await adminGetUser(env, userId));
    if (method === "PATCH") return jsonResponse(await adminUpdateUser(env, userId, admin, await parseJson(request)));
    return jsonResponse(await adminDeleteUser(env, userId, admin, await parseJson(request)));
  }

  // Access grants: list, change expiry, revoke one grant, delete one permanently.
  if (path === "/api/admin/grants" && method === "GET") {
    await requireAdmin(env, request);
    return jsonResponse(await adminListGrants(env, url.searchParams));
  }
  const grantMatch = /^\/api\/admin\/grants\/(\d+)(\/revoke)?$/.exec(path);
  if (grantMatch) {
    const admin = await requireAdmin(env, request);
    const grantId = positiveInteger(grantMatch[1], "grant_id");
    if (!grantMatch[2] && method === "PATCH") {
      return jsonResponse(await adminUpdateGrant(env, grantId, admin, await parseJson(request)));
    }
    if (grantMatch[2] && method === "POST") {
      return jsonResponse(await adminRevokeGrant(env, grantId, admin, await parseJson(request)));
    }
    if (!grantMatch[2] && method === "DELETE") {
      return jsonResponse(await adminDeleteGrant(env, grantId));
    }
  }

  // Payment records: create an invoice for a user, read one, cancel an open one, delete one permanently.
  // Confirm and reject are handled above.
  if (path === "/api/admin/payments" && method === "POST") {
    const admin = await requireAdmin(env, request);
    return jsonResponse(await adminCreatePayment(env, admin, await parseJson(request)));
  }
  const paymentMatch = /^\/api\/admin\/payments\/(\d+)$/.exec(path);
  if (paymentMatch && method === "GET") {
    await requireAdmin(env, request);
    return jsonResponse(await adminGetPayment(env, positiveInteger(paymentMatch[1], "payment_id")));
  }
  if (paymentMatch && method === "DELETE") {
    await requireAdmin(env, request);
    return jsonResponse(await adminDeletePayment(env, positiveInteger(paymentMatch[1], "payment_id")));
  }
  const paymentCancelMatch = /^\/api\/admin\/payments\/(\d+)\/cancel$/.exec(path);
  if (paymentCancelMatch && method === "POST") {
    const admin = await requireAdmin(env, request);
    return jsonResponse(await adminCancelPayment(env, positiveInteger(paymentCancelMatch[1], "payment_id"), admin, await parseJson(request)));
  }

  if (path === "/api/me/trade-settings" && method === "GET") {
    const user = await authenticated(env, request);
    return jsonResponse(await getTradeSettings(env, user));
  }
  if (path === "/api/me/trade-settings" && method === "PUT") {
    const user = await authenticated(env, request);
    return jsonResponse(await updateTradeSettings(env, user, await parseJson(request)));
  }

  if (path === "/api/me/broker" && method === "GET") {
    const user = await authenticated(env, request);
    return jsonResponse(await getBrokerChoice(env, user));
  }
  if (path === "/api/me/broker" && method === "PUT") {
    const user = await authenticated(env, request);
    return jsonResponse(await updateBrokerChoice(env, user, await parseJson(request)));
  }

  // The user's own MT4/MT5 account via MetaApi. Manual-confirm orders only;
  // trading funds stay with the user's broker (see worker/src/metaapi.js).
  if (path === "/api/me/mt-account" && method === "GET") {
    const user = await authenticated(env, request);
    return jsonResponse(await getMtAccount(env, user));
  }
  if (path === "/api/me/mt-account" && method === "POST") {
    const user = await authenticated(env, request);
    return jsonResponse(await connectMtAccount(env, user, await parseJson(request)));
  }
  if (path === "/api/me/mt-account" && method === "DELETE") {
    const user = await authenticated(env, request);
    return jsonResponse(await disconnectMtAccount(env, user));
  }
  if (path === "/api/me/mt-account/kill-switch" && method === "PUT") {
    const user = await authenticated(env, request);
    return jsonResponse(await setKillSwitch(env, user, await parseJson(request)));
  }
  if (path === "/api/me/mt-account/auto-trade" && method === "PUT") {
    const { user } = await requirePaidAccess(env, request);
    return jsonResponse(await setAutoTrade(env, user, await parseJson(request)));
  }
  if (path === "/api/me/mt-account/trade" && method === "POST") {
    const { user } = await requirePaidAccess(env, request);
    return jsonResponse(await executeTrade(env, user, await parseJson(request)));
  }

  // Public broker information: no account, no orders, no money. See worker/src/brokers.js.
  // The list is static reference data: let browsers and CDNs reuse it for 10 minutes.
  if (path === "/api/brokers" && method === "GET") {
    return jsonResponse(listBrokers(), 200, { "Cache-Control": "public, max-age=600" });
  }
  if (path === "/api/brokers/best-fit" && method === "GET") {
    let criteria;
    try {
      criteria = parseCriteria(url.searchParams);
    } catch (err) {
      throw new ApiError(400, err.message);
    }
    // Matches depend only on the query string and the static list: reuse them for 5 minutes.
    return jsonResponse(bestFit(criteria), 200, { "Cache-Control": "public, max-age=300" });
  }
  if (path === "/api/universe" && method === "GET") {
    await requirePaidAccess(env, request);
    return jsonResponse(UNIVERSE);
  }
  if (path === "/api/scan" && method === "GET") {
    await requirePaidAccess(env, request);
    return signalResponse(env, "scan");
  }
  if (path === "/api/instructions" && method === "GET") {
    await requirePaidAccess(env, request);
    return signalResponse(env, "instructions");
  }
  const pairMatch = /^\/api\/pair\/([A-Za-z0-9]+)$/.exec(path);
  if (pairMatch && method === "GET") {
    await requirePaidAccess(env, request);
    const symbol = pairMatch[1].toUpperCase();
    if (!SYMBOLS.has(symbol)) throw new ApiError(404, `unknown symbol ${symbol}`);
    return signalResponse(env, `pair:${symbol}`);
  }
  if (path === "/api/backtest" && method === "GET") {
    await requirePaidAccess(env, request);
    return jsonResponse(await listBacktests(env));
  }
  const backtestMatch = /^\/api\/backtest\/([A-Za-z0-9]+)$/.exec(path);
  if (backtestMatch && method === "GET") {
    await requirePaidAccess(env, request);
    return backtestResponse(env, backtestMatch[1]);
  }

  if (path.startsWith("/api/")) throw new ApiError(404, "not found");
  return errorResponse(404, "not found");
}

// The native Android and iOS shells (Capacitor) load the app from these origins and send the
// bearer token in a header, so they are the only cross-origin callers allowed. The web app is
// same-origin through the Pages proxy and needs no CORS.
const NATIVE_APP_ORIGINS = new Set(["capacitor://localhost", "https://localhost"]);

function nativeCorsHeaders(request) {
  const origin = request.headers.get("Origin");
  if (!origin || !NATIVE_APP_ORIGINS.has(origin)) return null;
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Authorization, Content-Type",
    "Access-Control-Max-Age": "600",
    Vary: "Origin",
  };
}

function withHeaders(response, extra) {
  const headers = new Headers(response.headers);
  for (const [name, value] of Object.entries(extra)) headers.set(name, value);
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

export default {
  // Cron (see triggers.crons in wrangler.jsonc): post new or changed signals to Telegram.
  async scheduled(_event, env, ctx) {
    ctx.waitUntil(
      runAutoTrades(env).catch((error) => {
        console.error("Auto-trade sweep failed", error?.name || "Error", error?.status || "");
      }),
    );
    ctx.waitUntil(
      postSignalUpdates(env).catch((error) => {
        console.error("Telegram signal post failed", error?.name || "Error", error?.status || "");
      }),
    );
    // Expired sessions are otherwise removed only when they are used again. Sweep them here.
    ctx.waitUntil(
      (async () => {
        await requireDatabase(env).prepare("DELETE FROM user_sessions WHERE expires_at <= ?")
          .bind(Math.floor(Date.now() / 1000)).run();
      })().catch((error) => {
        console.error("Session cleanup failed", error?.name || "Error");
      }),
    );
  },

  async fetch(request, env) {
    const cors = nativeCorsHeaders(request);
    if (cors && request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: cors });
    }
    let response;
    try {
      response = await handleApi(request, env);
    } catch (error) {
      if (error instanceof ApiError) response = errorResponse(error.status, error.detail);
      else {
        console.error("Worker API request failed", error?.name || "Error");
        response = errorResponse(500, "internal server error");
      }
    }
    return cors ? withHeaders(response, cors) : response;
  },
};
