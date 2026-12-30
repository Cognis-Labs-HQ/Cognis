CREATE TABLE IF NOT EXISTS notification_provider_configs (
  sender_id TEXT PRIMARY KEY,
  config_json TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS user_notification_prefs (
  account_id TEXT NOT NULL,
  category TEXT NOT NULL,
  sender_id TEXT NOT NULL,
  PRIMARY KEY (account_id, category, sender_id)
);
