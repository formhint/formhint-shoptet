// The Cloudflare Worker: wires the configuration (wrangler.jsonc, secrets) to the add-on's server (app.ts).
import { handle } from "./app.ts";
import { deriveKeys, type Keys } from "./crypto.ts";
import type { Env, ExecutionContext } from "./env.ts";
import { Shoptet } from "./shoptet.ts";
import { D1Store } from "./store.ts";

let cached: { secret: string; keys: Keys } | null = null;

async function keysFor(secret: string): Promise<Keys> {
  if (cached?.secret !== secret) cached = { secret, keys: await deriveKeys(secret) };
  return cached.keys;
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const keys = await keysFor(env.SECRET_KEY);
    const oauthUrl = env.SHOPTET_OAUTH_URL.endsWith("/") ? env.SHOPTET_OAUTH_URL : `${env.SHOPTET_OAUTH_URL}/`;
    return handle(
      request,
      {
        store: new D1Store(env.DB, keys.tokens),
        shoptet: new Shoptet({
          clientId: env.SHOPTET_CLIENT_ID,
          clientSecret: env.SHOPTET_CLIENT_SECRET,
          oauthUrl,
          apiBase: (env.SHOPTET_API_URL || "https://api.myshoptet.com").replace(/\/+$/, ""),
        }),
        keys,
        publicOrigin: env.PUBLIC_ORIGIN.replace(/\/+$/, ""),
        formhintApi: env.FORMHINT_API,
      },
      ctx,
    );
  },
};
