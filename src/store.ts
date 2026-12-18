// The installations: one row per shop that has the add-on, in D1. The OAuth access token, the webhook signature
// key and the cached API access token are encrypted (AES-GCM) before they are written.
import { decrypt, encrypt } from "./crypto.ts";
import type { D1Database } from "./env.ts";
import { DEFAULT_SETTINGS, readSettings, type Settings } from "./settings.ts";

export interface Installation {
  eshopId: number;
  // The shop's address and name, for the settings page; "" until the API has told them.
  eshopUrl: string;
  eshopName: string;
  // The installation's OAuth access token: it never leaves this server.
  oauthToken: string;
  // The shop's own OAuth server, which signs its administrators in to the settings page; "" until known.
  oauthUrl: string;
  // The key Shoptet signs this shop's webhooks with; "" until generated.
  signatureKey: string;
  // "paused" while Shoptet has suspended the add-on in this shop (addon:suspend, addon:terminate).
  status: "active" | "paused";
  settings: Settings;
  // A short-lived API access token and when it expires (ms since the epoch), so each one is used while valid.
  apiToken: string;
  apiTokenExpires: number;
}

export function newInstallation(eshopId: number, oauthToken: string, eshopUrl: string): Installation {
  return {
    eshopId,
    eshopUrl,
    eshopName: "",
    oauthToken,
    oauthUrl: "",
    signatureKey: "",
    status: "active",
    settings: { ...DEFAULT_SETTINGS },
    apiToken: "",
    apiTokenExpires: 0,
  };
}

export interface Store {
  get(eshopId: number): Promise<Installation | null>;
  put(installation: Installation): Promise<void>;
  delete(eshopId: number): Promise<void>;
}

interface Row {
  eshop_id: number;
  eshop_url: string;
  eshop_name: string;
  oauth_token: string;
  oauth_url: string;
  signature_key: string;
  status: string;
  settings: string;
  api_token: string;
  api_token_expires: number;
}

export class D1Store implements Store {
  private readonly db: D1Database;
  private readonly key: CryptoKey;

  constructor(db: D1Database, key: CryptoKey) {
    this.db = db;
    this.key = key;
  }

  async get(eshopId: number): Promise<Installation | null> {
    const row = await this.db.prepare("SELECT * FROM installations WHERE eshop_id = ?").bind(eshopId).first<Row>();
    if (!row) return null;
    return {
      eshopId: row.eshop_id,
      eshopUrl: row.eshop_url,
      eshopName: row.eshop_name,
      oauthToken: await decrypt(this.key, row.oauth_token),
      oauthUrl: row.oauth_url,
      signatureKey: await decrypt(this.key, row.signature_key),
      status: row.status === "paused" ? "paused" : "active",
      settings: readSettings(row.settings),
      apiToken: await decrypt(this.key, row.api_token),
      apiTokenExpires: row.api_token_expires,
    };
  }

  async put(installation: Installation): Promise<void> {
    const now = new Date().toISOString();
    await this.db
      .prepare(
        `INSERT INTO installations (eshop_id, eshop_url, eshop_name, oauth_token, oauth_url, signature_key, status,
           settings, api_token, api_token_expires, installed_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (eshop_id) DO UPDATE SET eshop_url = excluded.eshop_url, eshop_name = excluded.eshop_name,
           oauth_token = excluded.oauth_token, oauth_url = excluded.oauth_url,
           signature_key = excluded.signature_key, status = excluded.status, settings = excluded.settings,
           api_token = excluded.api_token, api_token_expires = excluded.api_token_expires,
           updated_at = excluded.updated_at`,
      )
      .bind(
        installation.eshopId,
        installation.eshopUrl,
        installation.eshopName,
        await encrypt(this.key, installation.oauthToken),
        installation.oauthUrl,
        await encrypt(this.key, installation.signatureKey),
        installation.status,
        JSON.stringify(installation.settings),
        await encrypt(this.key, installation.apiToken),
        installation.apiTokenExpires,
        now,
        now,
      )
      .run();
  }

  async delete(eshopId: number): Promise<void> {
    await this.db.prepare("DELETE FROM installations WHERE eshop_id = ?").bind(eshopId).run();
  }
}

// For the tests: the same contract, in memory, with copies so a caller can't change what is stored.
export class MemoryStore implements Store {
  readonly rows = new Map<number, Installation>();

  async get(eshopId: number): Promise<Installation | null> {
    const row = this.rows.get(eshopId);
    return row ? structuredClone(row) : null;
  }

  async put(installation: Installation): Promise<void> {
    this.rows.set(installation.eshopId, structuredClone(installation));
  }

  async delete(eshopId: number): Promise<void> {
    this.rows.delete(eshopId);
  }
}
