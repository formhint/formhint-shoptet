import assert from "node:assert/strict";
import { test } from "node:test";
import { DEFAULT_SETTINGS, parseForm, readSettings, snippet } from "./settings.ts";
import { SNIPPET_MAX } from "./shoptet.ts";

function formOf(fields: Record<string, string>): FormData {
  const form = new FormData();
  for (const [name, value] of Object.entries(fields)) form.set(name, value);
  return form;
}

test("stored settings fall back to the defaults for what is missing or wrong", () => {
  assert.deepEqual(readSettings("{}"), DEFAULT_SETTINGS);
  assert.deepEqual(readSettings("not json"), DEFAULT_SETTINGS);
  assert.deepEqual(readSettings('{"key":"<script>","email":"yes","phone":false}'), { ...DEFAULT_SETTINGS, phone: false });
  assert.equal(readSettings('{"key":"pk_abcdefghijklmnopqrstuvwx"}').key, "pk_abcdefghijklmnopqrstuvwx");
});

test("the form turns on the checkboxes it carries and off the others", () => {
  const { settings, error } = parseForm(formOf({ key: " pk_abcdefghijklmnopqrstuvwx ", email: "on", names: "on" }), DEFAULT_SETTINGS);
  assert.equal(error, "");
  assert.deepEqual(settings, {
    key: "pk_abcdefghijklmnopqrstuvwx",
    warnings: false,
    email: true,
    disposable: false,
    phone: false,
    names: true,
  });
});

test("a key that can't be formhint's is refused and the previous one kept", () => {
  const previous = { ...DEFAULT_SETTINGS, key: "pk_previouskey12345678" };
  const { settings, error } = parseForm(formOf({ key: "sk_live_secret", warnings: "on" }), previous);
  assert.equal(error, "key");
  assert.equal(settings.key, "pk_previouskey12345678");
  assert.equal(settings.warnings, true);
  assert.equal(parseForm(formOf({ key: "" }), previous).settings.key, "");
});

test("the snippet sets the shop's configuration and can't be broken out of", () => {
  const html = snippet({ ...DEFAULT_SETTINGS, key: "pk_abcdefghijklmnopqrstuvwx" }, "https://api.formhint.com");
  assert.equal(
    html,
    '<script>window.formhintShoptet={"key":"pk_abcdefghijklmnopqrstuvwx","api":"https://api.formhint.com","warnings":true,"checks":{"email":true,"disposable":false,"phone":true,"names":true}};</script>',
  );
  const hostile = snippet(DEFAULT_SETTINGS, "https://x/</script><script>alert(1)</script>&\u2028");
  assert.equal(hostile.indexOf("</script>"), hostile.length - "</script>".length);
  assert.ok(!hostile.includes("&"));
  assert.ok(html.length < SNIPPET_MAX);
});
