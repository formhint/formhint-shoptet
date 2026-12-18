// The storefront script on a page of its own, offline: the shop's page, Shoptet's CDN and every other address
// are answered by the browser itself (context.route), so nothing leaves the machine and no key is needed.
//
//   npm run test:e2e
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { after, before, test } from "node:test";
import { chromium, type Browser } from "playwright";

const SHOP = "https://shop.formhint.test/objednavka/krok-2/";
const CDN = "https://cdn.formhint.test/addon/";
const STOREFRONT = new URL("../../storefront/", import.meta.url);

// A checkout's address form, the shop's settings, and HTML that a review or a note brought onto the page
// without any script: an element named currentScript, which shadows document.currentScript.
const PAGE = `<!doctype html><meta charset="utf-8">
<script>window.formhintShoptet = { key: "pk_e2e_test_key_000000", api: "https://api.formhint.test" };</script>
<div class="note"><img name="currentScript" src="https://elsewhere.test/addon/pixel.png" alt=""></div>
<form id="order-form"><input id="billStreet"><input id="billZip"><input id="billCity"></form>
<script src="${CDN}formhint-shoptet.js" defer></script>`;

let browser: Browser | undefined;
let skip = "";

before(async () => {
  try {
    browser = await chromium.launch();
  } catch (error) {
    skip = `chromium cannot start here: ${String(error).split("\n")[0]}`;
  }
});

after(async () => {
  await browser?.close();
});

test("an element named currentScript does not choose where the widget is loaded from", async (t) => {
  if (skip) return t.skip(skip);
  const context = await browser!.newContext();
  const scripts: string[] = [];
  await context.route("**/*", async (route) => {
    const request = route.request();
    const url = request.url();
    if (request.resourceType() === "script") scripts.push(url);
    if (url === SHOP) return route.fulfill({ contentType: "text/html; charset=utf-8", body: PAGE });
    const name = url.startsWith(CDN) ? url.slice(CDN.length) : "";
    if (/^formhint-(shoptet|widget)\.js$/.test(name)) {
      return route.fulfill({ contentType: "application/javascript", body: readFileSync(new URL(name, STOREFRONT)) });
    }
    return route.fulfill({ status: 204 });
  });
  const page = await context.newPage();
  await page.goto(SHOP);
  for (let attempt = 0; attempt < 50 && scripts.length < 2; attempt++) await page.waitForTimeout(100);
  await page.waitForTimeout(200);
  assert.deepEqual(scripts, [`${CDN}formhint-shoptet.js`, `${CDN}formhint-widget.js`]);
  await page.waitForFunction(() => document.getElementById("billStreet")?.getAttribute("role") === "combobox");
  await context.close();
});
