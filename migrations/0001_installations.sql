-- One row per shop that has the add-on installed. Tokens and the webhook signature key are encrypted by the
-- Worker (AES-GCM, src/crypto.ts) before they are written; nothing a shop's customers type is stored.
CREATE TABLE installations (
  eshop_id INTEGER PRIMARY KEY,
  eshop_url TEXT NOT NULL DEFAULT '',
  eshop_name TEXT NOT NULL DEFAULT '',
  oauth_token TEXT NOT NULL,
  oauth_url TEXT NOT NULL DEFAULT '',
  signature_key TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused')),
  settings TEXT NOT NULL DEFAULT '{}',
  api_token TEXT NOT NULL DEFAULT '',
  api_token_expires INTEGER NOT NULL DEFAULT 0,
  installed_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
