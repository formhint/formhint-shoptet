// What the Worker gets from Cloudflare (wrangler.jsonc): its D1 database, settings and secrets. The D1 types are
// the few this Worker uses, so it needs no type package.

export interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  run(): Promise<unknown>;
}

export interface D1Database {
  prepare(query: string): D1PreparedStatement;
}

export interface ExecutionContext {
  waitUntil(promise: Promise<unknown>): void;
}

export interface Env {
  DB: D1Database;
  // This Worker's own origin, as Shoptet calls it: https://shoptet.formhint.com.
  PUBLIC_ORIGIN: string;
  // Where the formhint API answers, written into each shop's settings for the widget.
  FORMHINT_API: string;
  // From the partner e-shop's administration: Connections → API partner → Access to API.
  SHOPTET_CLIENT_ID: string;
  // The partner's OAuth server, ending in a slash: https://12345.myshoptet.com/action/ApiOAuthServer/.
  SHOPTET_OAUTH_URL: string;
  // The Shoptet API, https://api.myshoptet.com unless set (a stand-in for tests).
  SHOPTET_API_URL?: string;
  // Secrets (wrangler secret put): the OAuth client secret, and the key that encrypts the shops' tokens and
  // signs the settings page's sessions.
  SHOPTET_CLIENT_SECRET: string;
  SECRET_KEY: string;
}
