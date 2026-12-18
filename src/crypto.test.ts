import assert from "node:assert/strict";
import { test } from "node:test";
import { decrypt, deriveKeys, encrypt, hmacSha1Hex, inRange, sameText, signToken, verifyToken } from "./crypto.ts";

const SECRET = "a test secret that is long enough for the key";

test("tokens are encrypted and decrypted, each time with another IV", async () => {
  const { tokens } = await deriveKeys(SECRET);
  const first = await encrypt(tokens, "oauth-token");
  const second = await encrypt(tokens, "oauth-token");
  assert.notEqual(first, second);
  assert.match(first, /^v1\./);
  assert.equal(await decrypt(tokens, first), "oauth-token");
  assert.equal(await encrypt(tokens, ""), "");
  assert.equal(await decrypt(tokens, ""), "");
});

test("a value encrypted under another secret can't be read", async () => {
  const sealed = await encrypt((await deriveKeys(SECRET)).tokens, "oauth-token");
  const other = await deriveKeys("another secret, also long enough for a key");
  await assert.rejects(decrypt(other.tokens, sealed));
});

test("a short secret is refused", async () => {
  await assert.rejects(deriveKeys("short"), /at least 32/);
});

test("signed tokens verify until they expire, and not once changed", async () => {
  const { sessions } = await deriveKeys(SECRET);
  const now = Date.UTC(2026, 11, 10, 12);
  const token = await signToken(sessions, "session", { exp: now / 1000 + 60, e: 42 });
  assert.deepEqual(await verifyToken(sessions, "session", token, now), { exp: now / 1000 + 60, e: 42, t: "session" });
  assert.equal(await verifyToken(sessions, "session", token, now + 61_000), null);
  const [body, signature] = token.split(".");
  const forged = Buffer.from(JSON.stringify({ exp: now / 1000 + 60, e: 43, t: "session" })).toString("base64url");
  assert.equal(await verifyToken(sessions, "session", `${forged}.${signature}`, now), null);
  assert.equal(await verifyToken(sessions, "session", `${body}.${signature}.x`, now), null);
  assert.equal(await verifyToken(sessions, "session", "", now), null);
});

test("a token signed for one purpose does not verify for another", async () => {
  const { sessions } = await deriveKeys(SECRET);
  const now = Date.UTC(2026, 11, 10, 12);
  const state = await signToken(sessions, "state", { exp: now / 1000 + 60, e: 42 });
  assert.equal(await verifyToken(sessions, "session", state, now), null);
  assert.ok(await verifyToken(sessions, "state", state, now));
  // A payload that names a purpose of its own doesn't change the one signed.
  const sneaky = await signToken(sessions, "state", { exp: now / 1000 + 60, e: 42, t: "session" });
  assert.equal(await verifyToken(sessions, "session", sneaky, now), null);
});

test("webhook signatures are computed as Shoptet's documentation shows", async () => {
  // The example from Shoptet's webhook documentation.
  const body = '{"eshopId":315185,"event":"addon:uninstall","eventCreated":"2019-09-23T22:01:36+0200","eventInstance":"315185"}';
  assert.equal(await hmacSha1Hex("61d1175f54c47dd67df14c17002a17b2", body), "a0e0a3e7689bd4c80e4d6ffcccb05235b864e1d0");
});

test("texts compare equal only when they are", () => {
  assert.equal(sameText("abc", "abc"), true);
  assert.equal(sameText("abc", "abd"), false);
  assert.equal(sameText("abc", "abcd"), false);
  assert.equal(sameText("", ""), true);
});

test("IPv4 addresses are matched against Shoptet's ranges", () => {
  assert.equal(inRange("185.184.254.17", "185.184.254.0/24"), true);
  assert.equal(inRange("185.184.255.17", "185.184.254.0/24"), false);
  assert.equal(inRange("78.24.15.127", "78.24.15.64/26"), true);
  assert.equal(inRange("78.24.15.128", "78.24.15.64/26"), false);
  assert.equal(inRange("2001:db8::1", "185.184.254.0/24"), false);
  assert.equal(inRange("", "185.184.254.0/24"), false);
  assert.equal(inRange("300.1.1.1", "0.0.0.0/0"), false);
});
