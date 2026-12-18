// The add-on's server against a fake Shoptet: the partner's OAuth server, the API and a shop's own OAuth server.
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { handle, type Deps } from "./app.ts";
import { deriveKeys, hmacSha1Hex, signToken } from "./crypto.ts";
import { DEFAULT_SETTINGS } from "./settings.ts";
import { Shoptet } from "./shoptet.ts";
import { MemoryStore, newInstallation } from "./store.ts";

const ORIGIN = "https://shoptet.formhint.example";
const PARTNER = "https://12345.myshoptet.com/action/ApiOAuthServer/";
const SHOP_OAUTH = "https://www.fenix.example/action/OAuthServer/";
const ESHOP = 222651;
const KEY = "pk_abcdefghijklmnopqrstuvwx";

interface Call {
  method: string;
  url: string;
  headers: Headers;
  body: string;
}

class FakeShoptet {
  calls: Call[] = [];
  tokensIssued = 0;
  validTokens = new Set<string>();
  // The next template include answers with this status instead of 200.
  failSnippet: number[] = [];
  snippets: string[] = [];

  fetch = async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const url = String(input);
    const method = init?.method ?? "GET";
    const headers = new Headers(init?.headers);
    const body = init?.body === undefined ? "" : String(init.body);
    this.calls.push({ method, url, headers, body });
    const json = (data: unknown, status = 200) => Response.json(data, { status });

    if (url === `${PARTNER}token` && method === "POST") {
      const sent = JSON.parse(body) as Record<string, string>;
      assert.equal(sent.grant_type, "authorization_code");
      assert.equal(sent.scope, "api");
      assert.equal(sent.redirect_uri, `${ORIGIN}/install`);
      assert.equal(sent.client_secret, "client-secret");
      if (sent.code !== "install-code") return json({ error: "invalid_grant" }, 400);
      return json({ access_token: "OAUTH", expires_in: null, eshopId: ESHOP, eshopUrl: "https://fenix.myshoptet.com/" });
    }
    if (url === `${PARTNER}getAccessToken`) {
      assert.equal(headers.get("Authorization"), "Bearer OAUTH");
      const token = `API-${++this.tokensIssued}`;
      this.validTokens.add(token);
      return json({ access_token: token, expires_in: 1800 });
    }
    if (url.startsWith("https://api.myshoptet.com/")) {
      if (!this.validTokens.has(headers.get("Shoptet-Access-Token") ?? "")) {
        return json({ data: null, errors: [{ errorCode: "invalid-token", message: "Invalid", instance: "access-token" }] }, 401);
      }
      if (url.endsWith("/api/eshop")) {
        return json({
          data: {
            contactInformation: { eshopId: ESHOP, eshopName: "Fenix", url: "https://www.fenix.example/" },
            urls: [{ ident: "oauth", url: SHOP_OAUTH.slice(0, -1) }],
          },
        });
      }
      if (url.endsWith("/api/webhooks/renew-signature-key")) return json({ data: { signatureKey: "sig-key" } });
      if (url.endsWith("/api/template-include") && method === "POST") {
        const status = this.failSnippet.shift();
        if (status) return json({ data: null, errors: [{ errorCode: "x", message: "failed", instance: "x" }] }, status);
        const sent = JSON.parse(body) as { data: { snippets: { location: string; html: string }[] } };
        assert.equal(sent.data.snippets[0].location, "common-header");
        this.snippets.push(sent.data.snippets[0].html);
        return json({ data: sent.data });
      }
    }
    if (url === `${SHOP_OAUTH}token` && method === "POST") {
      const sent = new URLSearchParams(body);
      assert.equal(sent.get("scope"), "basic_eshop");
      assert.equal(sent.get("redirect_uri"), `${ORIGIN}/oauth/callback`);
      const users: Record<string, string> = { "admin-code": "USER", "other-shop-code": "OTHER" };
      const token = users[sent.get("code") ?? ""];
      return token ? json({ access_token: token, expires_in: 43200 }) : json({ error: "invalid_grant" }, 400);
    }
    if (url === `${SHOP_OAUTH}resource?method=getBasicEshop`) {
      const projects: Record<string, number> = { "Bearer USER": ESHOP, "Bearer OTHER": 999 };
      const id = projects[headers.get("Authorization") ?? ""];
      return json({ success: true, data: { user: { email: "admin@fenix.example" }, project: { id, url: "https://www.fenix.example/" } } });
    }
    throw new Error(`unexpected call: ${method} ${url}`);
  };
}

let shoptet: FakeShoptet;
let store: MemoryStore;
let deps: Deps;
let logs: string[];
let now: number;

beforeEach(async () => {
  shoptet = new FakeShoptet();
  store = new MemoryStore();
  logs = [];
  now = Date.UTC(2026, 11, 10, 12);
  deps = {
    store,
    shoptet: new Shoptet({ clientId: "client-id", clientSecret: "client-secret", oauthUrl: PARTNER, apiBase: "https://api.myshoptet.com" }, shoptet.fetch),
    keys: await deriveKeys("a test secret that is long enough for the key"),
    publicOrigin: ORIGIN,
    formhintApi: "https://api.formhint.com",
    now: () => now,
    log: (message) => logs.push(message),
  };
});

async function call(path: string, init: RequestInit = {}): Promise<Response> {
  const pending: Promise<unknown>[] = [];
  const response = await handle(new Request(`${ORIGIN}${path}`, init), deps, { waitUntil: (p) => pending.push(p) });
  await Promise.all(pending);
  return response;
}

function setCookies(response: Response): Record<string, string> {
  const cookies: Record<string, string> = {};
  for (const line of response.headers.getSetCookie()) {
    const [pair] = line.split(";");
    const [name, ...value] = pair.split("=");
    cookies[name] = value.join("=");
  }
  return cookies;
}

async function installed(): Promise<void> {
  assert.equal((await call("/install?code=install-code")).status, 200);
}

// Signs the administrator in the full way and returns the session cookie.
async function signedIn(): Promise<string> {
  const start = await call(`/settings?eshopId=${ESHOP}&language=cs`);
  assert.equal(start.status, 302);
  const target = new URL(start.headers.get("Location") ?? "");
  const nonce = setCookies(start).fh_state;
  const back = await call(`/oauth/callback?code=admin-code&state=${target.searchParams.get("state")}`, {
    headers: { Cookie: `fh_state=${nonce}` },
  });
  assert.equal(back.status, 302);
  return setCookies(back).fh_session;
}

function csrfOf(html: string): string {
  return /name="csrf" value="([^"]+)"/.exec(html)?.[1] ?? "";
}

test("an installation keeps the token, then learns the shop and gets a signature key", async () => {
  await installed();
  const installation = await store.get(ESHOP);
  assert.ok(installation);
  assert.equal(installation.oauthToken, "OAUTH");
  assert.equal(installation.eshopName, "Fenix");
  assert.equal(installation.eshopUrl, "https://www.fenix.example/");
  assert.equal(installation.oauthUrl, SHOP_OAUTH);
  assert.equal(installation.signatureKey, "sig-key");
  // Without a key there is nothing to put into the shop yet.
  assert.deepEqual(shoptet.snippets, []);
  assert.equal(shoptet.tokensIssued, 1);
});

test("a failed installation answers an error and stores nothing", async () => {
  const response = await call("/install?code=wrong");
  assert.equal(response.status, 502);
  assert.equal(store.rows.size, 0);
  assert.equal((await call("/install")).status, 400);
});

test("a shop that installs again keeps its settings and gets them back in its header", async () => {
  const earlier = newInstallation(ESHOP, "OLD", "https://fenix.myshoptet.com/");
  earlier.settings = { ...DEFAULT_SETTINGS, key: KEY, phone: false };
  earlier.status = "paused";
  await store.put(earlier);
  await installed();
  const installation = await store.get(ESHOP);
  assert.equal(installation?.oauthToken, "OAUTH");
  assert.equal(installation?.status, "active");
  assert.equal(installation?.settings.phone, false);
  assert.equal(shoptet.snippets.length, 1);
  assert.ok(shoptet.snippets[0].includes(KEY));
});

test("webhooks: signed uninstall deletes the shop; a wrong signature changes nothing", async () => {
  await installed();
  const body = JSON.stringify({ eshopId: ESHOP, event: "addon:uninstall", eventCreated: "2026-12-10T12:00:00+0100", eventInstance: String(ESHOP) });
  const forged = await call("/webhook", { method: "POST", body, headers: { "Shoptet-Webhook-Signature": "0".repeat(40) } });
  assert.equal(forged.status, 401);
  assert.ok(await store.get(ESHOP));
  const signature = await hmacSha1Hex("sig-key", body);
  const signed = await call("/webhook", { method: "POST", body, headers: { "Shoptet-Webhook-Signature": signature } });
  assert.equal(signed.status, 200);
  assert.equal(await store.get(ESHOP), null);
});

test("webhooks: suspend and terminate pause the shop, approve resumes it", async () => {
  await installed();
  for (const [event, status] of [["addon:suspend", "paused"], ["addon:approve", "active"], ["addon:terminate", "paused"]]) {
    const body = JSON.stringify({ eshopId: ESHOP, event, eventInstance: ESHOP });
    const response = await call("/webhook", { method: "POST", body, headers: { "Shoptet-Webhook-Signature": await hmacSha1Hex("sig-key", body) } });
    assert.equal(response.status, 200);
    assert.equal((await store.get(ESHOP))?.status, status, event);
  }
});

test("webhooks before the signature key is known are believed only from Shoptet's addresses", async () => {
  await store.put(newInstallation(ESHOP, "OAUTH", ""));
  const body = JSON.stringify({ eshopId: ESHOP, event: "addon:uninstall", eventInstance: ESHOP });
  assert.equal((await call("/webhook", { method: "POST", body, headers: { "CF-Connecting-IP": "203.0.113.9" } })).status, 401);
  assert.ok(await store.get(ESHOP));
  assert.equal((await call("/webhook", { method: "POST", body, headers: { "CF-Connecting-IP": "185.184.254.20" } })).status, 200);
  assert.equal(await store.get(ESHOP), null);
  // An unknown shop or a body that isn't an event.
  assert.equal((await call("/webhook", { method: "POST", body })).status, 200);
  assert.equal((await call("/webhook", { method: "POST", body: "nope" })).status, 400);
});

test("the settings page signs the administrator in through the shop's OAuth server", async () => {
  await installed();
  const start = await call(`/settings?eshopId=${ESHOP}&language=cs`);
  const target = new URL(start.headers.get("Location") ?? "");
  assert.equal(`${target.origin}${target.pathname}`, `${SHOP_OAUTH}authorize`);
  assert.equal(target.searchParams.get("client_id"), "client-id");
  assert.equal(target.searchParams.get("scope"), "basic_eshop");
  assert.equal(target.searchParams.get("response_type"), "code");
  assert.equal(target.searchParams.get("redirect_uri"), `${ORIGIN}/oauth/callback`);
  assert.match(start.headers.getSetCookie()[0], /^fh_state=.+; Path=\/oauth\/callback; .*HttpOnly; Secure; SameSite=None; Partitioned/);

  const session = await signedIn();
  const page = await call(`/settings?eshopId=${ESHOP}&language=cs`, { headers: { Cookie: `fh_session=${session}` } });
  assert.equal(page.status, 200);
  const html = await page.text();
  assert.match(html, /<html lang="cs">/);
  assert.match(html, /API klíč/);
  assert.match(html, /www\.fenix\.example/);
  assert.ok(csrfOf(html));
  assert.equal(page.headers.get("Cache-Control"), "no-store");
});

test("the callback refuses a state without its cookie, and an administrator of another shop", async () => {
  await installed();
  const start = await call(`/settings?eshopId=${ESHOP}&language=sk`);
  const state = new URL(start.headers.get("Location") ?? "").searchParams.get("state");
  const nonce = setCookies(start).fh_state;
  assert.equal((await call(`/oauth/callback?code=admin-code&state=${state}`)).status, 400);
  const other = await call(`/oauth/callback?code=other-shop-code&state=${state}`, { headers: { Cookie: `fh_state=${nonce}` } });
  assert.equal(other.status, 403);
  assert.match(await other.text(), /iného obchodu/);
  assert.equal((await call(`/oauth/callback?code=admin-code&state=forged`, { headers: { Cookie: `fh_state=${nonce}` } })).status, 400);
});

test("simplified OAuth: a code in the settings address signs in at once", async () => {
  await installed();
  const response = await call(`/settings?eshopId=${ESHOP}&language=en&code=admin-code`);
  assert.equal(response.status, 302);
  assert.equal(response.headers.get("Location"), `${ORIGIN}/settings?eshopId=${ESHOP}&language=en`);
  assert.ok(setCookies(response).fh_session);
});

test("saving puts the settings into the shop's header, reusing the API token", async () => {
  await installed();
  const session = await signedIn();
  const cookie = { Cookie: `fh_session=${session}` };
  const csrf = csrfOf(await (await call(`/settings?eshopId=${ESHOP}&language=cs`, { headers: cookie })).text());

  const form = new URLSearchParams({ csrf, key: KEY, warnings: "on", email: "on", phone: "on" });
  const saved = await call(`/settings?eshopId=${ESHOP}&language=cs`, { method: "POST", body: form, headers: cookie });
  assert.equal(saved.status, 200);
  assert.match(await saved.text(), /Uloženo/);
  assert.deepEqual((await store.get(ESHOP))?.settings, { key: KEY, warnings: true, email: true, disposable: false, phone: true, names: false });
  assert.equal(shoptet.snippets.length, 1);
  assert.ok(shoptet.snippets[0].startsWith('<script>window.formhintShoptet={"key":"pk_abcdefghijklmnopqrstuvwx"'));

  const again = await call(`/settings?eshopId=${ESHOP}&language=cs`, { method: "POST", body: form, headers: cookie });
  assert.equal(again.status, 200);
  // The install's token was still valid: no new one.
  assert.equal(shoptet.tokensIssued, 1);
});

test("an expired API token is replaced once; a failure is reported but the settings are kept", async () => {
  await installed();
  const session = await signedIn();
  const cookie = { Cookie: `fh_session=${session}` };
  const csrf = csrfOf(await (await call(`/settings?eshopId=${ESHOP}`, { headers: cookie })).text());
  const form = new URLSearchParams({ csrf, key: KEY });

  shoptet.validTokens.clear();
  assert.equal((await call(`/settings?eshopId=${ESHOP}`, { method: "POST", body: form, headers: cookie })).status, 200);
  assert.equal(shoptet.tokensIssued, 2);

  shoptet.failSnippet.push(500);
  const failed = await call(`/settings?eshopId=${ESHOP}`, { method: "POST", body: form, headers: cookie });
  assert.equal(failed.status, 502);
  assert.match(await failed.text(), /hasn’t taken the change/);
  assert.equal((await store.get(ESHOP))?.settings.key, KEY);
});

test("saving needs the session of this shop and the form's CSRF token; a wrong key is refused", async () => {
  await installed();
  const session = await signedIn();
  const cookie = { Cookie: `fh_session=${session}` };
  const csrf = csrfOf(await (await call(`/settings?eshopId=${ESHOP}`, { headers: cookie })).text());

  const noToken = await call(`/settings?eshopId=${ESHOP}`, { method: "POST", body: new URLSearchParams({ key: KEY }), headers: cookie });
  assert.equal(noToken.status, 403);
  const noSession = await call(`/settings?eshopId=${ESHOP}`, { method: "POST", body: new URLSearchParams({ csrf, key: KEY }) });
  assert.equal(noSession.status, 403);
  const otherShop = await call(`/settings?eshopId=999`, { method: "POST", body: new URLSearchParams({ csrf, key: KEY }), headers: cookie });
  assert.equal(otherShop.status, 403);

  const wrongKey = await call(`/settings?eshopId=${ESHOP}&language=en`, {
    method: "POST",
    body: new URLSearchParams({ csrf, key: "not-a-key" }),
    headers: cookie,
  });
  assert.equal(wrongKey.status, 422);
  assert.match(await wrongKey.text(), /not a formhint API key/);
  assert.equal(shoptet.snippets.length, 0);
});

test("the OAuth state an anonymous visitor gets is not a settings session", async () => {
  await installed();
  const start = await call(`/settings?eshopId=${ESHOP}`);
  const state = new URL(start.headers.get("Location") ?? "").searchParams.get("state") ?? "";
  assert.ok(state);
  const cookie = { Cookie: `fh_session=${state}` };
  // Without a CSRF token in the state, an empty form field used to match it.
  const saved = await call(`/settings?eshopId=${ESHOP}`, { method: "POST", body: new URLSearchParams({ csrf: "", key: KEY }), headers: cookie });
  assert.equal(saved.status, 403);
  assert.equal((await call(`/settings?eshopId=${ESHOP}`, { headers: cookie })).status, 302);
  assert.equal((await store.get(ESHOP))?.settings.key, "");
  assert.equal(shoptet.snippets.length, 0);
});

test("a signed session without a CSRF token of its own is refused", async () => {
  await installed();
  const session = await signToken(deps.keys.sessions, "session", { exp: Math.floor(now / 1000) + 600, e: ESHOP });
  const cookie = { Cookie: `fh_session=${session}` };
  const saved = await call(`/settings?eshopId=${ESHOP}`, { method: "POST", body: new URLSearchParams({ csrf: "", key: KEY }), headers: cookie });
  assert.equal(saved.status, 403);
  assert.equal((await store.get(ESHOP))?.settings.key, "");
});

test("a session expires after two hours", async () => {
  await installed();
  const session = await signedIn();
  now += 2 * 3600 * 1000 + 1000;
  const response = await call(`/settings?eshopId=${ESHOP}`, { headers: { Cookie: `fh_session=${session}` } });
  assert.equal(response.status, 302);
});

test("a paused shop saves its settings without touching Shoptet", async () => {
  await installed();
  const session = await signedIn();
  const cookie = { Cookie: `fh_session=${session}` };
  const csrf = csrfOf(await (await call(`/settings?eshopId=${ESHOP}`, { headers: cookie })).text());
  const installation = await store.get(ESHOP);
  await store.put({ ...installation!, status: "paused" });
  const calls = shoptet.calls.length;
  const response = await call(`/settings?eshopId=${ESHOP}`, { method: "POST", body: new URLSearchParams({ csrf, key: KEY }), headers: cookie });
  assert.equal(response.status, 200);
  assert.match(await response.text(), /paused/);
  assert.equal(shoptet.calls.length, calls);
  assert.equal((await store.get(ESHOP))?.settings.key, KEY);
});

test("pages for a shop that isn't installed, a missing id, and unknown paths", async () => {
  assert.equal((await call(`/settings?eshopId=${ESHOP}`)).status, 404);
  assert.equal((await call(`/settings`)).status, 400);
  assert.equal((await call(`/nothing`)).status, 404);
  assert.equal((await call(`/health`)).status, 200);
  assert.deepEqual(logs, []);
});
