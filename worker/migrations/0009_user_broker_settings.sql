-- The broker each registered user has chosen to use with the signals. NULL / no row means no
-- broker chosen. Read and written only by the account owner (GET and PUT /api/me/broker).
-- Choosing a broker sends no orders and moves no money. Automatic trading is not built; see
-- docs/LIVE_TRADING_PLAN.md.
CREATE TABLE IF NOT EXISTS user_broker_settings (
    user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    broker_id TEXT NOT NULL,
    updated_at REAL NOT NULL
);
