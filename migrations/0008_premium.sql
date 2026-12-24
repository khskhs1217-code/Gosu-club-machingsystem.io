ALTER TABLE accounts ADD COLUMN premium_until INTEGER;
ALTER TABLE accounts ADD COLUMN premium_source TEXT;
CREATE TABLE IF NOT EXISTS premium_subscriptions (id TEXT PRIMARY KEY, account_id TEXT NOT NULL, provider TEXT, provider_subscription_id TEXT, status TEXT NOT NULL DEFAULT 'pending', price_krw INTEGER NOT NULL DEFAULT 9900, current_period_end INTEGER, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS idx_premium_subscriptions_account ON premium_subscriptions(account_id);
ALTER TABLE accounts ADD COLUMN club_member INTEGER NOT NULL DEFAULT 0;
ALTER TABLE accounts ADD COLUMN club_checked_at INTEGER;
ALTER TABLE accounts ADD COLUMN premium_refund_policy_agreed_at INTEGER;
ALTER TABLE accounts ADD COLUMN premium_first_used_at INTEGER;
