-- Auto-trade switch per connected MT account. Off by default; the kill switch
-- overrides it. signal_key dedupes auto orders so one signal is placed once.
ALTER TABLE user_mt_accounts ADD COLUMN auto_trade INTEGER NOT NULL DEFAULT 0;
ALTER TABLE user_mt_accounts ADD COLUMN auto_max_trades_day INTEGER NOT NULL DEFAULT 5;
ALTER TABLE mt_trade_orders ADD COLUMN signal_key TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS idx_mt_orders_signal_key
    ON mt_trade_orders (user_id, signal_key) WHERE signal_key IS NOT NULL;
