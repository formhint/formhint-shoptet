// The storefront script in a real Shoptet checkout: Shoptet's public template demo shops, as a customer fills in
// checkout step 2. Nothing is ordered. The add-on's files are served as Shoptet's CDN would serve them, and the
// page's calls to the formhint API go to FORMHINT_E2E_API:
//
//   FORMHINT_E2E_API=https://api.formhint.com FORMHINT_E2E_KEY=pk_… npm run test:e2e
//
// The key must allow the demo shops' domains (classic.shoptet.cz, disco.shoptet.cz). A formhint server of your
// own that allows those domains needs no key. Without FORMHINT_E2E_API the tests are skipped.
// SHOPTET_E2E_SHOTS=<folder> also saves the screenshots used in the documentation.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { after, before, describe, test } from "node:test";
import { chromium, type Browser, type BrowserContext, type Page } from "playwright";

const API = process.env.FORMHINT_E2E_API ?? "";
const KEY = process.env.FORMHINT_E2E_KEY ?? "";
const SHOTS = process.env.SHOPTET_E2E_SHOTS ?? "";
// Screenshots come from the first shop only.
const shotsFor = (shop: string) => (SHOTS && shop === SHOPS[0] ? SHOTS : "");
const SHOPS = (process.env.SHOPTET_E2E_SHOPS ?? "https://classic.shoptet.cz,https://disco.shoptet.cz").split(",");
// Stand-ins for Shoptet's CDN and the API, so the page loads the files under test and its API calls can be
// sent on from here.
const CDN = "https://cdn.formhint.test/addon/";
const API_STAND_IN = "https://api.formhint.test";
const STOREFRONT = new URL("../../storefront/", import.meta.url);

async function serve(context: BrowserContext, shop: string): Promise<void> {
  await context.route(`${CDN}**`, async (route) => {
    const name = new URL(route.request().url()).pathname.split("/").pop() ?? "";
    if (!/^formhint-(shoptet|widget)\.js$/.test(name)) return route.fulfill({ status: 404 });
    await route.fulfill({ contentType: "application/javascript", body: readFileSync(new URL(name, STOREFRONT)) });
  });
  await context.route(`${API_STAND_IN}/**`, async (route) => {
    const asked = new URL(route.request().url());
    const target = new URL(asked.pathname + asked.search, API);
    // The page carries the stand-in settings' key: the real one, or none for a server that allows the shop.
    if (KEY) target.searchParams.set("key", KEY);
    else target.searchParams.delete("key");
    const answer = await fetch(target, { headers: { Origin: shop, Referer: `${shop}/` } });
    await route.fulfill({
      status: answer.status,
      headers: { "Content-Type": answer.headers.get("Content-Type") ?? "application/json", "Access-Control-Allow-Origin": shop },
      body: Buffer.from(await answer.arrayBuffer()),
    });
  });
  // What the add-on puts into the shop: the shop's settings (template include) and the shared script (custom code).
  await context.addInitScript(
    ({ cdn, api }) => {
      // The shop's page only, not the frames it embeds (a tracking pixel's iframe).
      if (window.top !== window) return;
      (window as unknown as { formhintShoptet: unknown }).formhintShoptet = {
        key: "pk_e2e_test_key_000000",
        api,
        warnings: true,
        checks: { email: true, disposable: false, phone: true, names: true },
      };
      document.addEventListener("DOMContentLoaded", () => {
        const script = document.createElement("script");
        script.src = `${cdn}formhint-shoptet.js`;
        script.defer = true;
        document.body.appendChild(script);
      });
    },
    { cdn: CDN, api: API_STAND_IN },
  );
}

// Checkout step 2 of a demo shop: a product in the cart, a carrier and a payment chosen in step 1.
async function checkout(page: Page, shop: string): Promise<void> {
  await page.goto(`${shop}/`);
  // The cookie bar would cover the form's lower part.
  const agree = page.getByRole("button", { name: /souhlasím|přijmout vše|přijmout|rozumím/i }).first();
  if (await agree.isVisible().catch(() => false)) await agree.click().catch(() => {});
  const product = await page.locator("a.image, .products .p a").first().getAttribute("href");
  await page.goto(new URL(product ?? "/", shop).href);
  await page.locator(".add-to-cart-button").first().click();
  await page.waitForTimeout(1500);
  await page.goto(`${shop}/objednavka/krok-1/`);
  const carrier = await page.evaluate(() => {
    // A carrier delivered to the door, then the first payment it allows.
    const radios = [...document.querySelectorAll<HTMLInputElement>("input[name=shippingId]:not([disabled])")];
    const home = radios.find((radio) => !/odběr|výdejn|box/i.test(radio.closest("label, div")?.textContent ?? ""));
    return (home ?? radios[0]).id;
  });
  await page.locator(`#${carrier}`).check({ force: true });
  await page.waitForTimeout(1200);
  const payment = await page.evaluate(
    () => document.querySelector<HTMLInputElement>("input[name=billingId]:not([disabled]):not(.disabled)")?.id ?? "",
  );
  await page.locator(`#${payment}`).check({ force: true });
  await page.waitForTimeout(1200);
  await Promise.all([
    page.waitForURL(/krok-2/, { timeout: 20000 }),
    page.evaluate(() => (document.getElementById("order-form") as HTMLFormElement).requestSubmit()),
  ]);
  await page.locator("#billStreet").waitFor();
  await page.waitForFunction(() => document.querySelector("#billStreet")?.getAttribute("role") === "combobox");
}

async function rows(page: Page): Promise<string[]> {
  const options = page.locator("li[role=option]");
  await options.first().waitFor({ timeout: 10000 });
  return (await options.allInnerTexts()).map((text) => text.trim().replace(/\s+/g, " "));
}

async function type(page: Page, selector: string, text: string): Promise<void> {
  const input = page.locator(selector);
  await input.click();
  await input.fill("");
  await input.pressSequentially(text, { delay: 40 });
}

async function until<T>(read: () => Promise<T>, expected: T, message: string): Promise<void> {
  let last: T | undefined;
  for (let attempt = 0; attempt < 50; attempt++) {
    last = await read();
    if (JSON.stringify(last) === JSON.stringify(expected)) return;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  assert.deepEqual(last, expected, message);
}

const values = (page: Page, ids: string[]) =>
  page.evaluate((all) => all.map((id) => document.querySelector<HTMLInputElement>(id)?.value ?? null), ids);
const noteAfter = (page: Page, id: string) =>
  page.evaluate((field) => {
    const next = document.getElementById(field)?.nextElementSibling;
    return next?.classList.contains("formhint-warning") ? next.textContent?.trim() ?? "" : "";
  }, id);

for (const shop of SHOPS) {
  describe(`Shoptet checkout on ${new URL(shop).hostname}`, { skip: API ? false : "FORMHINT_E2E_API is not set" }, () => {
    let browser: Browser;
    let page: Page;
    const errors: string[] = [];

    before(async () => {
      browser = await chromium.launch();
      const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: "cs-CZ" });
      await serve(context, shop);
      page = await context.newPage();
      page.on("pageerror", (error) => errors.push(String(error)));
      page.on("console", (message) => {
        if (message.type() === "error" && /formhint/i.test(message.text())) errors.push(message.text());
      });
      await checkout(page, shop);
    });

    after(async () => {
      await browser?.close();
    });

    test("a street picked in the billing address fills postcode and city, the number goes to its own field", async () => {
      await type(page, "#billStreet", "vaclavske namesti praha");
      const offered = await rows(page);
      assert.ok(offered.some((row) => row.includes("Václavské náměstí") && row.includes("Praha")), offered.join(" | "));
      if (shotsFor(shop)) {
        await page.screenshot({ path: `${shotsFor(shop)}/checkout-suggestions.png`, clip: await around(page, "#billStreet", 420) });
      }
      await page.locator("li[role=option]", { hasText: "110 00 Praha" }).first().click();
      await until(() => values(page, ["#billStreet", "#billZip", "#billCity"]), ["Václavské náměstí", "110 00", "Praha"], "pick");
      if (await page.locator("#billHouseNumber").count()) {
        // The street's house numbers are offered under the street field; typing one narrows them, and the pick
        // goes to the shop's own house number field.
        await rows(page);
        await page.keyboard.type("1", { delay: 40 });
        await rows(page);
        await page.keyboard.press("Enter");
        await until(async () => (await values(page, ["#billStreet"]))[0], "Václavské náměstí", "street kept");
        assert.match((await values(page, ["#billHouseNumber"]))[0] ?? "", /^1/);
      }
    });

    test("Shoptet's own validation accepts the filled address", async () => {
      await page.locator("#billFullName").click();
      await page.waitForTimeout(400);
      const shoptetErrors = await page.evaluate(() =>
        ["billStreet", "billHouseNumber", "billZip", "billCity"]
          .map((id) => document.getElementById(id))
          .filter((field) => field?.classList.contains("error-field"))
          .map((field) => field?.id),
      );
      assert.deepEqual(shoptetErrors, []);
    });

    test("a mistyped email domain gets a note in the shop's language, and its fix", async () => {
      await type(page, "#email", "jan.novak@gmial.com");
      await page.keyboard.press("Tab");
      await page.locator("button.formhint-fix").waitFor({ timeout: 10000 });
      assert.equal(await noteAfter(page, "email"), "Neměli jste na mysli jan.novak@gmail.com?");
      if (shotsFor(shop)) await page.screenshot({ path: `${shotsFor(shop)}/checkout-email.png`, clip: await around(page, "#email", 120) });
      await page.locator("button.formhint-fix").click();
      await until(() => values(page, ["#email"]), ["jan.novak@gmail.com"], "email fix");
    });

    test("a phone number the country doesn't have gets a note until it is whole", async () => {
      await type(page, "#phone", "12");
      await page.keyboard.press("Tab");
      await until(() => noteAfter(page, "phone"), "Zkontrolujte prosím telefonní číslo.", "phone note");
      await type(page, "#phone", "601123456");
      await page.keyboard.press("Tab");
      await until(() => noteAfter(page, "phone"), "", "phone note gone");
    });

    test("keyboard mash as the name gets a note", async () => {
      await type(page, "#billFullName", "asdf asdf");
      await page.keyboard.press("Tab");
      await until(() => noteAfter(page, "billFullName"), "Zkontrolujte prosím jméno.", "name note");
      await type(page, "#billFullName", "Jan Novák");
      await page.keyboard.press("Tab");
      await until(() => noteAfter(page, "billFullName"), "", "name note gone");
    });

    test("another shipping address gets suggestions too, and the billing country can change", async () => {
      await page.keyboard.press("Escape");
      // As a customer does it: the label (some templates draw their own checkbox over the input).
      const label = page.locator('label[for="another-shipping"]').first();
      if (await label.isVisible()) await label.click();
      else await page.locator("#another-shipping").check({ force: true });
      await page.locator("#deliveryStreet").waitFor({ state: "visible" });
      await type(page, "#deliveryStreet", "karlova praha");
      await rows(page);
      await page.locator("li[role=option]", { hasText: "Praha" }).first().click();
      await until(async () => (await values(page, ["#deliveryCity"]))[0], "Praha", "delivery pick");

      const slovakia = await page.evaluate(
        () => document.querySelector<HTMLOptionElement>('#billCountryId option[data-code="SK"]')?.value ?? "",
      );
      // With another shipping address, Shoptet lets the billing country differ: the suggestions follow it.
      assert.ok(slovakia, "the demo shop sells to Slovakia");
      assert.equal(await page.locator("#billCountryId").isEnabled(), true);
      await page.locator("#billCountryId").selectOption(slovakia);
      await page.waitForTimeout(500);
      await type(page, "#billStreet", "hlavna kos");
      const offered = await rows(page);
      assert.ok(offered[0].includes("Košice"), offered.join(" | "));
      assert.deepEqual(errors, []);
    });
  });
}

// The part of the page around a field: from a little above it to `height` below, the form's width.
async function around(page: Page, selector: string, height: number) {
  await page.evaluate((field) => document.querySelector(field)?.scrollIntoView({ block: "center" }), selector);
  await page.waitForTimeout(300);
  const box = await page.locator(selector).boundingBox();
  const form = await page.locator("#order-form").boundingBox();
  assert.ok(box && form);
  return { x: form.x, y: Math.max(0, box.y - 60), width: Math.min(form.width, 760), height: height + 60 };
}
