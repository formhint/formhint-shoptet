// The Shoptet API and OAuth servers, as the add-on uses them. Every call the add-on makes is here, so the list of
// endpoints given to Shoptet's review (docs/review.md) can be checked against this file.
//
// Two OAuth servers:
// - the partner's (SHOPTET_OAUTH_URL, from the partner administration): installs (token) and hands out
//   short-lived API access tokens (getAccessToken);
// - each shop's own (from GET /api/eshop, urls[ident=oauth]): signs a shop's administrator in to the settings
//   page (authorize, token, resource?method=getBasicEshop), scope basic_eshop.

export class ShoptetError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(message: string, status: number, code = "") {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export interface ShoptetConfig {
  clientId: string;
  clientSecret: string;
  // The partner's OAuth server, ending in a slash.
  oauthUrl: string;
  apiBase: string;
}

export type Fetch = (input: string | URL | Request, init?: RequestInit) => Promise<Response>;

export interface InstallToken {
  oauthToken: string;
  eshopId: number;
  eshopUrl: string;
}

export interface EshopInfo {
  eshopId: number;
  name: string;
  url: string;
  // The shop's own OAuth server, ending in a slash; "" where the API names none.
  oauthUrl: string;
}

export const SNIPPET_LOCATION = "common-header";
// Shoptet's limit for one snippet.
export const SNIPPET_MAX = 8192;

export class Shoptet {
  private readonly config: ShoptetConfig;
  private readonly fetcher: Fetch;

  constructor(config: ShoptetConfig, fetcher: Fetch = (input, init) => fetch(input, init)) {
    this.config = config;
    this.fetcher = fetcher;
  }

  // Installation: the code Shoptet sent to the install URL, for the installation's OAuth access token.
  async installToken(code: string, redirectUri: string): Promise<InstallToken> {
    const response = await this.fetcher(`${this.config.oauthUrl}token`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({
        client_id: this.config.clientId,
        client_secret: this.config.clientSecret,
        code,
        grant_type: "authorization_code",
        redirect_uri: redirectUri,
        scope: "api",
      }),
    });
    const body = await json(response);
    const token = body.access_token;
    const eshopId = Number(body.eshopId);
    if (!response.ok || typeof token !== "string" || !Number.isInteger(eshopId) || eshopId <= 0) {
      throw new ShoptetError(`install token: ${describe(body)}`, response.status);
    }
    return { oauthToken: token, eshopId, eshopUrl: typeof body.eshopUrl === "string" ? body.eshopUrl : "" };
  }

  // A short-lived API access token for one installation (30 minutes; at most 5 valid at once).
  async apiAccessToken(oauthToken: string, now = Date.now()): Promise<{ token: string; expires: number }> {
    const response = await this.fetcher(`${this.config.oauthUrl}getAccessToken`, {
      headers: { Authorization: `Bearer ${oauthToken}`, Accept: "application/json" },
    });
    const body = await json(response);
    if (!response.ok || typeof body.access_token !== "string") {
      throw new ShoptetError(`API access token: ${describe(body)}`, response.status);
    }
    const seconds = typeof body.expires_in === "number" ? body.expires_in : 1800;
    // A minute's margin, so a token isn't used at the very end of its life.
    return { token: body.access_token, expires: now + Math.max(0, seconds - 60) * 1000 };
  }

  // GET /api/eshop: the shop's id, name, address and OAuth server.
  async eshopInfo(apiToken: string): Promise<EshopInfo> {
    const data = (await this.api(apiToken, "GET", "/api/eshop")) as {
      contactInformation?: { eshopId?: number; eshopName?: string; url?: string };
      urls?: { ident?: string; url?: string }[];
    };
    const oauth = data.urls?.find((url) => url.ident === "oauth")?.url ?? "";
    return {
      eshopId: Number(data.contactInformation?.eshopId ?? 0),
      name: data.contactInformation?.eshopName ?? "",
      url: data.contactInformation?.url ?? "",
      oauthUrl: oauth === "" || oauth.endsWith("/") ? oauth : `${oauth}/`,
    };
  }

  // POST /api/webhooks/renew-signature-key: the key Shoptet signs this shop's webhooks with from now on.
  async renewSignatureKey(apiToken: string): Promise<string> {
    const data = (await this.api(apiToken, "POST", "/api/webhooks/renew-signature-key")) as { signatureKey?: string };
    if (typeof data.signatureKey !== "string" || data.signatureKey === "") {
      throw new ShoptetError("renew-signature-key: no key in the answer", 200);
    }
    return data.signatureKey;
  }

  // POST /api/template-include: puts the shop's settings into its page header (replacing the earlier ones).
  async putSnippet(apiToken: string, html: string): Promise<void> {
    if (html.length > SNIPPET_MAX) throw new ShoptetError("snippet longer than Shoptet allows", 413);
    await this.api(apiToken, "POST", "/api/template-include", {
      data: { snippets: [{ location: SNIPPET_LOCATION, html }] },
    });
  }

  private async api(apiToken: string, method: string, path: string, body?: unknown): Promise<unknown> {
    const response = await this.fetcher(`${this.config.apiBase}${path}`, {
      method,
      headers: { "Shoptet-Access-Token": apiToken, "Content-Type": "application/json", Accept: "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const answer = await json(response);
    if (!response.ok) {
      const error = Array.isArray(answer.errors) ? (answer.errors[0] as { errorCode?: string } | undefined) : undefined;
      throw new ShoptetError(`${method} ${path}: ${describe(answer)}`, response.status, error?.errorCode ?? "");
    }
    return answer.data ?? {};
  }

  // Sign-in of a shop's administrator: where to send them, on the shop's own OAuth server.
  adminAuthorizeUrl(shopOAuthUrl: string, redirectUri: string, state: string): string {
    const url = new URL(`${shopOAuthUrl}authorize`);
    url.search = new URLSearchParams({
      client_id: this.config.clientId,
      scope: "basic_eshop",
      response_type: "code",
      redirect_uri: redirectUri,
      state,
    }).toString();
    return url.toString();
  }

  // The code the administrator came back with, for the id of the shop they administer.
  async adminEshopId(shopOAuthUrl: string, code: string, redirectUri: string): Promise<number> {
    const response = await this.fetcher(`${shopOAuthUrl}token`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
      body: new URLSearchParams({
        code,
        grant_type: "authorization_code",
        client_id: this.config.clientId,
        client_secret: this.config.clientSecret,
        redirect_uri: redirectUri,
        scope: "basic_eshop",
      }),
    });
    const token = await json(response);
    if (!response.ok || typeof token.access_token !== "string") {
      throw new ShoptetError(`administrator token: ${describe(token)}`, response.status);
    }
    const identity = await this.fetcher(`${shopOAuthUrl}resource?method=getBasicEshop`, {
      headers: { Authorization: `Bearer ${token.access_token}`, Accept: "application/json" },
    });
    const body = await json(identity);
    const project = (body.data as { project?: { id?: number } } | undefined)?.project;
    const eshopId = Number(project?.id ?? 0);
    if (!identity.ok || body.success !== true || !Number.isInteger(eshopId) || eshopId <= 0) {
      throw new ShoptetError(`administrator's shop: ${describe(body)}`, identity.status);
    }
    return eshopId;
  }
}

async function json(response: Response): Promise<Record<string, unknown>> {
  try {
    const body: unknown = await response.json();
    return body && typeof body === "object" ? (body as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

// An error answer in a line for the log, without tokens: Shoptet's error codes and messages only.
function describe(body: Record<string, unknown>): string {
  if (Array.isArray(body.errors) && body.errors.length) {
    return body.errors
      .map((error) => {
        const { errorCode, message } = error as { errorCode?: string; message?: string };
        return `${errorCode ?? "error"}: ${message ?? ""}`;
      })
      .join("; ");
  }
  if (typeof body.error === "string") return body.error;
  return "unexpected answer";
}
