-- Each user's own MT4/MT5 broker account, connected through MetaApi so a signal
-- can be placed on it after the user confirms. The MT password is sent once to
-- MetaApi during provisioning and is never stored here. Trading funds stay with
-- the user's broker: deposits and withdrawals happen only through the broker's
-- approved payment methods. Access (subscription) payments are separate and go
-- to the operator wallet configured in payment settings.
CREATE TABLE IF NOT EXISTS user_mt_accounts (
    user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    metaapi_account_id TEXT NOT NULL,
    login TEXT NOT NULL,
    server TEXT NOT NULL,
    platform TEXT NOT NULL CHECK (platform IN ('mt4', 'mt5')),
    account_type TEXT NOT NULL DEFAULT 'demo' CHECK (account_type IN ('demo', 'live')),
    kill_switch INTEGER NOT NULL DEFAULT 0,
    created_at REAL NOT NULL,
    updated_at REAL NOT NULL
);

-- Audit trail of every order this app sends to a user's broker account.
CREATE TABLE IF NOT EXISTS mt_trade_orders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    symbol TEXT NOT NULL,
    side TEXT NOT NULL CHECK (side IN ('BUY', 'SELL')),
    volume REAL NOT NULL,
    stop_loss REAL,
    take_profit REAL,
    status TEXT NOT NULL,
    broker_order_id TEXT,
    detail TEXT,
    created_at REAL NOT NULL
);
