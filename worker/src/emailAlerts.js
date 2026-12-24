import { ApiError, requireDatabase } from "./http.js";

// Collect individual email addresses for signal alerts. Opt-in only, one row
// per address, re-subscribing reactivates. Admins can list/export subscribers.
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function validateEmail(value) {
  const email = String(value || "").trim().toLowerCase();
  if (!EMAIL_RE.test(email) || email.length > 254) {
    throw new ApiError(422, "enter a valid email address");
  }
  return email;
}

export async function subscribeEmail(env, body, now = Date.now() / 1000) {
  const email = validateEmail(body?.email);
  const source = ["landing", "dashboard", "pricing"].includes(body?.source) ? body.source : "landing";
  const db = requireDatabase(env);
  await db
    .prepare(`INSERT INTO email_alert_subscribers (email, source, status, created_at, updated_at)
              VALUES (?, ?, 'active', ?, ?)
              ON CONFLICT(email) DO UPDATE SET status = 'active', source = excluded.source,
                updated_at = excluded.updated_at`)
    .bind(email, source, now, now)
    .run();
  return { subscribed: true, email, message: "You're on the list — signal alerts will go to this email." };
}

export async function unsubscribeEmail(env, body, now = Date.now() / 1000) {
  const email = validateEmail(body?.email);
  await requireDatabase(env)
    .prepare("UPDATE email_alert_subscribers SET status = 'unsubscribed', updated_at = ? WHERE email = ?")
    .bind(now, email)
    .run();
  return { unsubscribed: true, email };
}

export async function listEmailSubscribers(env) {
  const rows = await requireDatabase(env)
    .prepare("SELECT email, source, status, created_at FROM email_alert_subscribers ORDER BY created_at DESC")
    .bind()
    .all();
  return { subscribers: rows.results || [], total: (rows.results || []).length };
}
