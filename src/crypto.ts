// Encryption of the shops' tokens at rest, signed session and state tokens for the settings page, and the
// check of Shoptet's webhook signatures. Web Crypto only: the same code runs in the Worker and in Node's tests.

const encoder = new TextEncoder();
const decoder = new TextDecoder();

export function toBase64Url(bytes: ArrayBuffer | Uint8Array): string {
  const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let binary = "";
  for (const byte of view) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function fromBase64Url(text: string): Uint8Array<ArrayBuffer> {
  const base64 = text.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(base64 + "=".repeat((4 - (base64.length % 4)) % 4));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

export interface Keys {
  // AES-GCM: the OAuth access tokens, the webhook signature keys and the cached API access tokens in D1.
  tokens: CryptoKey;
  // HMAC-SHA256: the settings page's session and OAuth state tokens.
  sessions: CryptoKey;
}

// Two keys from the one SECRET_KEY, each for its own purpose (HKDF).
export async function deriveKeys(secret: string): Promise<Keys> {
  if (secret.length < 32) throw new Error("SECRET_KEY must be at least 32 characters");
  const material = await crypto.subtle.importKey("raw", encoder.encode(secret), "HKDF", false, ["deriveKey"]);
  const derive = (info: string, algorithm: AesKeyGenParams | HmacKeyGenParams, usages: KeyUsage[]) =>
    crypto.subtle.deriveKey(
      { name: "HKDF", hash: "SHA-256", salt: new Uint8Array(0), info: encoder.encode(info) },
      material,
      algorithm,
      false,
      usages,
    );
  return {
    tokens: await derive("formhint-shoptet tokens", { name: "AES-GCM", length: 256 }, ["encrypt", "decrypt"]),
    sessions: await derive("formhint-shoptet sessions", { name: "HMAC", hash: "SHA-256", length: 256 }, [
      "sign",
      "verify",
    ]),
  };
}

// "v1.<iv>.<ciphertext>"; "" stays "".
export async function encrypt(key: CryptoKey, text: string): Promise<string> {
  if (text === "") return "";
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const sealed = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, encoder.encode(text));
  return `v1.${toBase64Url(iv)}.${toBase64Url(sealed)}`;
}

export async function decrypt(key: CryptoKey, sealed: string): Promise<string> {
  if (sealed === "") return "";
  const [version, iv, data] = sealed.split(".");
  if (version !== "v1" || !iv || !data) throw new Error("unknown encrypted value");
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: fromBase64Url(iv) }, key, fromBase64Url(data));
  return decoder.decode(plain);
}

// A signed token for a JSON payload that carries its own expiry (exp, in seconds since the epoch) and what it
// is for (t). One key signs both the settings sessions and the OAuth states, so the purpose is signed with the
// rest: a state must never pass as a session.
export async function signToken(
  key: CryptoKey,
  purpose: string,
  payload: { exp: number } & Record<string, unknown>,
): Promise<string> {
  const body = toBase64Url(encoder.encode(JSON.stringify({ ...payload, t: purpose })));
  const signature = await crypto.subtle.sign("HMAC", key, encoder.encode(body));
  return `${body}.${toBase64Url(signature)}`;
}

// The payload of a token signed with this key for this purpose that has not expired, else null.
export async function verifyToken<T extends { exp: number }>(
  key: CryptoKey,
  purpose: string,
  token: string,
  now = Date.now(),
): Promise<T | null> {
  const [body, signature, extra] = token.split(".");
  if (!body || !signature || extra !== undefined) return null;
  try {
    const valid = await crypto.subtle.verify("HMAC", key, fromBase64Url(signature), encoder.encode(body));
    if (!valid) return null;
    const payload = JSON.parse(decoder.decode(fromBase64Url(body))) as T & { t?: unknown };
    if (payload.t !== purpose) return null;
    return typeof payload.exp === "number" && payload.exp * 1000 > now ? payload : null;
  } catch {
    return null;
  }
}

// Shoptet-Webhook-Signature: the hex HMAC-SHA1 of the raw body with the shop's signature key.
export async function hmacSha1Hex(secret: string, body: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-1" }, false, [
    "sign",
  ]);
  const digest = new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode(body)));
  return [...digest].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

// Compares two strings in time that doesn't depend on where they differ.
export function sameText(a: string, b: string): boolean {
  const left = encoder.encode(a);
  const right = encoder.encode(b);
  let difference = left.length ^ right.length;
  for (let i = 0; i < Math.max(left.length, right.length); i++) difference |= (left[i] ?? 0) ^ (right[i] ?? 0);
  return difference === 0;
}

export function randomToken(bytes = 24): string {
  return toBase64Url(crypto.getRandomValues(new Uint8Array(bytes)));
}

// Whether an IPv4 address lies in a CIDR range such as 185.184.254.0/24.
export function inRange(ip: string, cidr: string): boolean {
  const [base, bits] = cidr.split("/");
  const address = ipv4(ip);
  const network = ipv4(base ?? "");
  const size = Number(bits);
  if (address === null || network === null || !Number.isInteger(size) || size < 0 || size > 32) return false;
  const mask = size === 0 ? 0 : (~0 << (32 - size)) >>> 0;
  return (address & mask) >>> 0 === (network & mask) >>> 0;
}

function ipv4(text: string): number | null {
  const parts = text.split(".");
  if (parts.length !== 4) return null;
  let value = 0;
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part) || Number(part) > 255) return null;
    value = value * 256 + Number(part);
  }
  return value;
}
