-- Individual email addresses collected for signal alerts (opt-in form).
CREATE TABLE IF NOT EXISTS email_alert_subscribers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT NOT NULL UNIQUE,
    source TEXT NOT NULL DEFAULT 'landing',
    status TEXT NOT NULL DEFAULT 'active',
    created_at REAL NOT NULL,
    updated_at REAL NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_email_alerts_status ON email_alert_subscribers (status);
