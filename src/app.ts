// The add-on's server: what Shoptet and a shop's administrator call.
//
//   GET  /install         Shoptet installs the add-on in a shop (?code=…): keep the shop's OAuth access token
//   POST /webhook         Shoptet: addon:uninstall, addon:suspend, addon:terminate, addon:approve
//   GET  /settings        the settings page (?eshopId=#SHOP_ID#&language=#LANGUAGE#), after the administrator
//                         has signed in through the shop's own OAuth server
//   POST /settings        saves the settings and writes them into the shop's page header (template include)
//   GET  /oauth/callback  where the shop's OAuth server sends the administrator back
//
// Nothing a shop's customers type comes here: the widget in the shop talks to the formhint API directly.
import { hmacSha1Hex, inRange, randomToken, sameText, signToken, verifyToken, type Keys } from "./crypto.ts";
import type { ExecutionContext } from "./env.ts";
import { type Language, messagePage, pickLanguage, settingsForm, type Message, type Notice } from "./page.ts";
import { parseForm, snippet } from "./settings.ts";
import { Shoptet, ShoptetError } from "./shoptet.ts";
import { newInstallation, type Installation, type Store } from "./store.ts";

export interface Deps {
  store: Store;
  shoptet: Shoptet;
  keys: Keys;
  // This server's origin, without a trailing slash.
  publicOrigin: string;
  formhintApi: string;
  now?: () => number;
  log?: (message: string) => void;
}

// Where Shoptet's installation calls and webhooks come from, for a webhook that can't be checked by its
// signature yet (the shop's signature key isn't known).
export const SHOPTET_RANGES = ["185.184.254.0/24", "78.24.15.64/26"];

const SESSION_COOKIE = "fh_session";
const STATE_COOKIE = "fh_state";
const SESSION_SECONDS = 2 * 3600;
const STATE_SECONDS = 10 * 60;
// What a signed token is for: the same key signs both, and neither may stand in for the other.
const SESSION_TOKEN = "session";
const STATE_TOKEN = "state";

interface Session {
  exp: number;
  e: number;
  // The form's CSRF token.
  c: string;
}

interface State {
  exp: number;
  e: number;
  l: Language;
  n: string;
}

export async function handle(request: Request, deps: Deps, ctx: ExecutionContext): Promise<Response> {
  const url = new URL(request.url);
  const route = `${request.method} ${url.pathname}`;
  try {
    switch (route) {
      case "GET /":
        return Response.redirect("https://formhint.com/", 302);
      case "GET /health":
        return text("ok");
      case "GET /install":
        return await install(url, deps, ctx);
      case "POST /webhook":
        return await webhook(request, deps);
      case "GET /settings":
        return await showSettings(request, url, deps);
      case "POST /settings":
        return await saveSettings(request, url, deps);
      case "GET /oauth/callback":
        return await oauthCallback(request, url, deps);
      default:
        return text("not found", 404);
    }
  } catch (error) {
    log(deps, `${route}: ${error instanceof Error ? error.message : String(error)}`);
    return text("server error", 500);
  }
}

// --- installation ---------------------------------------------------------------------------------------------

// Shoptet waits at most 5 seconds and wants 200: only the token is fetched and kept here. The rest (the shop's
// details, the webhook signature key, the settings snippet) follows after the answer.
async function install(url: URL, deps: Deps, ctx: ExecutionContext): Promise<Response> {
  const code = url.searchParams.get("code") ?? "";
  if (!code) return text("missing code", 400);
  let token;
  try {
    token = await deps.shoptet.installToken(code, `${deps.publicOrigin}/install`);
  } catch (error) {
    log(deps, `install: ${error instanceof Error ? error.message : String(error)}`);
    return text("installation failed", 502);
  }
  // A shop that installs the add-on again keeps its settings.
  const earlier = await deps.store.get(token.eshopId);
  const installation: Installation = earlier
    ? {
        ...earlier,
        oauthToken: token.oauthToken,
        eshopUrl: token.eshopUrl || earlier.eshopUrl,
        status: "active",
        signatureKey: "",
        apiToken: "",
        apiTokenExpires: 0,
      }
    : newInstallation(token.eshopId, token.oauthToken, token.eshopUrl);
  await deps.store.put(installation);
  ctx.waitUntil(
    setUp(deps, token.eshopId).catch((error) =>
      log(deps, `set-up of ${token.eshopId}: ${error instanceof Error ? error.message : String(error)}`),
    ),
  );
  return text("OK");
}

// After an installation: the shop's name, address and OAuth server, a webhook signature key, and the settings
// snippet where the shop already has a key (a reinstallation).
export async function setUp(deps: Deps, eshopId: number): Promise<void> {
  const installation = await deps.store.get(eshopId);
  if (!installation) return;
  await withApi(deps, installation, async (token) => {
    const info = await deps.shoptet.eshopInfo(token);
    installation.eshopName = info.name;
    installation.eshopUrl = info.url || installation.eshopUrl;
    installation.oauthUrl = info.oauthUrl;
    installation.signatureKey = await deps.shoptet.renewSignatureKey(token);
    await deps.store.put(installation);
    if (installation.settings.key) await deps.shoptet.putSnippet(token, snippet(installation.settings, deps.formhintApi));
  });
}

// Runs calls with a valid API access token: the cached one while it lasts, else a new one, kept for the next
// call (Shoptet allows 5 valid tokens per installation). A token Shoptet refuses is replaced once.
async function withApi(deps: Deps, installation: Installation, calls: (token: string) => Promise<void>): Promise<void> {
  const now = deps.now?.() ?? Date.now();
  const fresh = async (): Promise<string> => {
    const { token, expires } = await deps.shoptet.apiAccessToken(installation.oauthToken, now);
    installation.apiToken = token;
    installation.apiTokenExpires = expires;
    await deps.store.put(installation);
    return token;
  };
  const token = installation.apiToken && installation.apiTokenExpires > now ? installation.apiToken : await fresh();
  try {
    await calls(token);
  } catch (error) {
    if (!(error instanceof ShoptetError) || error.status !== 401) throw error;
    await calls(await fresh());
  }
}

// --- webhooks -------------------------------------------------------------------------------------------------

async function webhook(request: Request, deps: Deps): Promise<Response> {
  const body = await request.text();
  let event: { eshopId?: unknown; event?: unknown };
  try {
    event = JSON.parse(body) as typeof event;
  } catch {
    return text("bad request", 400);
  }
  const eshopId = Number(event.eshopId);
  if (!Number.isInteger(eshopId) || eshopId <= 0 || typeof event.event !== "string") return text("bad request", 400);
  const installation = await deps.store.get(eshopId);
  if (!installation) return text("OK");
  if (!(await fromShoptet(request, body, installation))) return text("bad signature", 401);
  switch (event.event) {
    case "addon:uninstall":
      await deps.store.delete(eshopId);
      break;
    case "addon:suspend":
    case "addon:terminate":
      await deps.store.put({ ...installation, status: "paused" });
      break;
    case "addon:approve":
      await deps.store.put({ ...installation, status: "active" });
      break;
  }
  return text("OK");
}

// Signed with the shop's key where it is known; until then, only Shoptet's addresses are believed.
async function fromShoptet(request: Request, body: string, installation: Installation): Promise<boolean> {
  if (installation.signatureKey) {
    const signature = (request.headers.get("Shoptet-Webhook-Signature") ?? "").trim().toLowerCase();
    return sameText(await hmacSha1Hex(installation.signatureKey, body), signature);
  }
  const ip = request.headers.get("CF-Connecting-IP") ?? "";
  return SHOPTET_RANGES.some((range) => inRange(ip, range));
}

// --- settings -------------------------------------------------------------------------------------------------

function settingsUrl(deps: Deps, eshopId: number, language: Language): string {
  return `${deps.publicOrigin}/settings?eshopId=${eshopId}&language=${language}`;
}

async function showSettings(request: Request, url: URL, deps: Deps): Promise<Response> {
  const language = pickLanguage(url.searchParams.get("language"));
  const eshopId = Number(url.searchParams.get("eshopId"));
  if (!Number.isInteger(eshopId) || eshopId <= 0) return page(language, "openFromAdmin", 400);
  const installation = await deps.store.get(eshopId);
  if (!installation) return page(language, "notInstalled", 404);

  const session = await readSession(request, deps);
  if (session && session.e === eshopId) return form(deps, installation, language, session, "");

  if (!installation.oauthUrl) {
    // The set-up after the installation hasn't finished (or failed): try it now.
    await setUp(deps, eshopId).catch((error) => log(deps, `set-up of ${eshopId}: ${String(error)}`));
    const updated = await deps.store.get(eshopId);
    if (!updated?.oauthUrl) return page(language, "tryLater", 503);
    installation.oauthUrl = updated.oauthUrl;
  }

  // Simplified OAuth: the administration put a one-time code in the address (#OAUTH_CODE#).
  const code = url.searchParams.get("code");
  if (code) return signIn(deps, installation, code, eshopId, language);

  const nonce = randomToken();
  const now = deps.now?.() ?? Date.now();
  const state = await signToken(deps.keys.sessions, STATE_TOKEN, {
    exp: Math.floor(now / 1000) + STATE_SECONDS,
    e: eshopId,
    l: language,
    n: nonce,
  } satisfies State);
  const target = deps.shoptet.adminAuthorizeUrl(installation.oauthUrl, `${deps.publicOrigin}/oauth/callback`, state);
  return redirect(target, cookie(STATE_COOKIE, nonce, STATE_SECONDS, "/oauth/callback"));
}

async function oauthCallback(request: Request, url: URL, deps: Deps): Promise<Response> {
  const state = await verifyToken<State>(
    deps.keys.sessions,
    STATE_TOKEN,
    url.searchParams.get("state") ?? "",
    deps.now?.(),
  );
  if (!state) return page("en", "expired", 400);
  const nonce = readCookie(request, STATE_COOKIE);
  if (!nonce || !sameText(nonce, state.n)) return page(state.l, "expired", 400);
  const installation = await deps.store.get(state.e);
  if (!installation?.oauthUrl) return page(state.l, "notInstalled", 404);
  const code = url.searchParams.get("code");
  if (!code) return page(state.l, "signInFailed", 400);
  const response = await signIn(deps, installation, code, state.e, state.l);
  response.headers.append("Set-Cookie", cookie(STATE_COOKIE, "", 0, "/oauth/callback"));
  return response;
}

// Exchanges the administrator's code on the shop's OAuth server and lets them in when it is this shop's.
async function signIn(deps: Deps, installation: Installation, code: string, eshopId: number, language: Language) {
  let signedIn: number;
  try {
    signedIn = await deps.shoptet.adminEshopId(installation.oauthUrl, code, `${deps.publicOrigin}/oauth/callback`);
  } catch (error) {
    log(deps, `sign-in to ${eshopId}: ${error instanceof Error ? error.message : String(error)}`);
    return page(language, "signInFailed", 403);
  }
  if (signedIn !== eshopId) return page(language, "otherShop", 403);
  const now = deps.now?.() ?? Date.now();
  const session = await signToken(deps.keys.sessions, SESSION_TOKEN, {
    exp: Math.floor(now / 1000) + SESSION_SECONDS,
    e: eshopId,
    c: randomToken(),
  } satisfies Session);
  // Back to the same page without the code in its address.
  return redirect(settingsUrl(deps, eshopId, language), cookie(SESSION_COOKIE, session, SESSION_SECONDS, "/"));
}

async function saveSettings(request: Request, url: URL, deps: Deps): Promise<Response> {
  const language = pickLanguage(url.searchParams.get("language"));
  const eshopId = Number(url.searchParams.get("eshopId"));
  const session = await readSession(request, deps);
  if (!session || session.e !== eshopId) return page(language, "expired", 403);
  const body = await request.formData();
  if (!sameText(String(body.get("csrf") ?? ""), session.c)) return page(language, "expired", 403);
  const installation = await deps.store.get(eshopId);
  if (!installation) return page(language, "notInstalled", 404);

  const { settings, error } = parseForm(body, installation.settings);
  installation.settings = settings;
  await deps.store.put(installation);
  if (error) return form(deps, installation, language, session, "keyInvalid", 422);
  if (installation.status === "paused") return form(deps, installation, language, session, "");
  try {
    await withApi(deps, installation, (token) =>
      deps.shoptet.putSnippet(token, snippet(installation.settings, deps.formhintApi)),
    );
  } catch (error) {
    log(deps, `snippet of ${eshopId}: ${error instanceof Error ? error.message : String(error)}`);
    return form(deps, installation, language, session, "notPublished", 502);
  }
  return form(deps, installation, language, session, "saved");
}

function form(
  deps: Deps,
  installation: Installation,
  language: Language,
  session: Session,
  notice: Notice,
  status = 200,
): Response {
  let domain = "";
  try {
    domain = installation.eshopUrl ? new URL(installation.eshopUrl).hostname : "";
  } catch {
    // An address Shoptet sent in another form: none shown.
  }
  return html(
    settingsForm({
      language,
      eshopId: installation.eshopId,
      domain,
      settings: installation.settings,
      paused: installation.status === "paused",
      csrf: session.c,
      notice,
    }),
    status,
  );
}

// A session token, signed as one, with a CSRF token of its own: an empty one would match an empty form field.
async function readSession(request: Request, deps: Deps): Promise<Session | null> {
  const token = readCookie(request, SESSION_COOKIE);
  const session = token ? await verifyToken<Session>(deps.keys.sessions, SESSION_TOKEN, token, deps.now?.()) : null;
  if (!session || !Number.isInteger(session.e) || typeof session.c !== "string" || session.c === "") return null;
  return session;
}

// --- HTTP helpers ---------------------------------------------------------------------------------------------

const PAGE_HEADERS = {
  "Content-Type": "text/html; charset=utf-8",
  "Cache-Control": "no-store",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
  "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'",
};

function html(body: string, status = 200): Response {
  return new Response(body, { status, headers: PAGE_HEADERS });
}

function page(language: Language, message: Message, status: number): Response {
  return html(messagePage(language, message), status);
}

function text(body: string, status = 200): Response {
  return new Response(body, { status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
}

function redirect(location: string, setCookie: string): Response {
  return new Response(null, {
    status: 302,
    headers: { Location: location, "Set-Cookie": setCookie, "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" },
  });
}

// SameSite=None and Partitioned: the settings page may open inside the Shoptet administration (an iframe).
function cookie(name: string, value: string, maxAge: number, path: string): string {
  return `${name}=${value}; Path=${path}; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=None; Partitioned`;
}

function readCookie(request: Request, name: string): string {
  for (const part of (request.headers.get("Cookie") ?? "").split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) return rest.join("=");
  }
  return "";
}

function log(deps: Deps, message: string): void {
  (deps.log ?? console.error)(message);
}
