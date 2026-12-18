# formhint for Shoptet

A [Shoptet](https://www.shoptet.cz/) add-on that brings [formhint](https://formhint.com/) to a shop's address forms: checkout step 2, registration and the customer's account settings.

As customers type their street, formhint suggests matching streets with their postcode and town. A pick fills the postcode and the town, and the house number goes to the shop's own house number field. When a customer leaves a field, a short note points out a mistyped email domain (with the fix one click away), a phone number its country doesn't have, or a name that looks like keyboard mash. Notes never change what the customer typed and never block an order.

![Street suggestions in a Shoptet checkout](docs/images/checkout-suggestions.png)

## How it works

```
 Shoptet administration ──install (OAuth code)──▶  add-on server  ◀──webhooks: uninstall, suspend, approve
 (shop's administrator) ──settings page (OAuth)─▶  (this repository, src/: Cloudflare Worker + D1)
                                                        │
                                                        │ POST /api/template-include
                                                        ▼
 shop's pages:  <head> window.formhintShoptet = { key, checks… }     ← the shop's settings
                storefront/formhint-shoptet.js  (Shoptet CDN)        ← shared by every shop
                storefront/formhint-widget.js   (Shoptet CDN)        ← loaded only on pages with an address form
                        │
                        └── what the customer types ──▶ formhint API (api.formhint.com)
```

- **Storefront** ([`storefront/`](storefront/)): the code that runs in the shop. [`formhint-shoptet.js`](storefront/formhint-shoptet.js) is the add-on's shared code: Shoptet serves it from its CDN to every shop with the add-on. On a page with an address form it loads [`formhint-widget.js`](storefront/formhint-widget.js), the formhint widget built unminified (`npm run vendor:widget`), and attaches it to Shoptet's fields (`#billStreet`, `#billHouseNumber`, `#billZip`, `#billCity`, the `delivery…` ones, `#email`, `#phone`, `#billFullName`). These ids are the same in all of Shoptet's templates. Country changes, "another shipping address" and the phone code list are followed. The notes are in the shop's language (cs, sk, hu, de, pl, ro, en).
- **Server** ([`src/`](src/)): a Cloudflare Worker with a D1 database. It receives the installation and keeps the shop's OAuth access token, encrypted. It runs the settings page, where the shop's administrator signs in through Shoptet and enters their formhint API key. On save it writes the shop's settings into the shop's page header through the Shoptet API (`template-include`). It also handles the uninstall, suspend and approve webhooks. It never sees what customers type.

The add-on reads no orders, customers or products. The Shoptet API calls it makes, and how often, are listed in [docs/review.md](docs/review.md).

## Setting it up in the partner administration

Partner e-shop administration → Connections → API partner → Add-ons → formhint:

| Field | Value |
| --- | --- |
| URL to receive the OAuth code | `https://shoptet.formhint.com/install` |
| Add-on settings URL | `https://shoptet.formhint.com/settings?eshopId=#SHOP_ID#&language=#LANGUAGE#` |
| URL for user authorization | `https://shoptet.formhint.com/oauth/callback` |
| Webhook URLs: uninstall, suspend, terminate, approve | `https://shoptet.formhint.com/webhook` |
| API endpoints | `GET /api/eshop`, `POST /api/template-include`, `POST /api/webhooks/renew-signature-key` |
| Custom code, common footer | `<script src="https://cdn.myshoptet.com/…/formhint-shoptet.js" defer></script>` (the CDN address the Addon Repository gives the storefront files) |

## Development

Node.js 22.18 or later. The tests run TypeScript directly.

```sh
npm ci
npm test              # the server: installation, webhooks, sign-in, settings, D1 storage, encryption
npm run check         # TypeScript and the storefront script's syntax
npm run dev           # the Worker locally (wrangler dev), with a local D1
```

The storefront is tested in a real Shoptet checkout: Shoptet's public template demo shops, without placing an order. The add-on's files are served as the CDN would serve them:

```sh
npx playwright install chromium
FORMHINT_E2E_API=https://api.formhint.com FORMHINT_E2E_KEY=pk_… npm run test:e2e
```

The key must allow `classic.shoptet.cz` and `disco.shoptet.cz`. A formhint server of your own that allows those domains needs no key.

`npm run vendor:widget` rebuilds `storefront/formhint-widget.js` from the formhint widget's source (in the formhint repository, where this add-on lives in `plugins/shoptet/`).

## Deployment

The server:

```sh
npx wrangler d1 create formhint-shoptet          # put the database_id into wrangler.jsonc
npx wrangler d1 migrations apply formhint-shoptet --remote
npx wrangler secret put SHOPTET_CLIENT_SECRET
npx wrangler secret put SECRET_KEY               # 32+ random characters; changing it makes stored tokens unreadable
npm run deploy
```

`SHOPTET_CLIENT_ID` and `SHOPTET_OAUTH_URL` (the partner's OAuth server, `https://<partner-shop>.myshoptet.com/action/ApiOAuthServer/`) go into `wrangler.jsonc`'s `vars`.

The storefront files reach Shoptet's CDN through Shoptet's [Addon Repository](https://shoptet-developers.vercel.app/tools-resources/addons-repository/overview), as Shoptet's frontend guidelines require.

## Privacy and security

- The shop's OAuth access token, its webhook signature key and the short-lived API tokens are encrypted in D1 (AES-GCM). The OAuth token never leaves the server.
- The settings page signs the administrator in through the shop's own Shoptet OAuth server (`basic_eshop`). It accepts only an administrator of the shop the settings belong to, with a CSRF token on the form.
- Webhooks are checked against Shoptet's signature (`Shoptet-Webhook-Signature`). Until the shop's signature key is known, they are checked against Shoptet's IP ranges.
- An uninstalled shop's row is deleted.
- What customers type goes from their browser to the formhint API, which doesn't store it: see [formhint's privacy policy](https://formhint.com/privacy/).

## License

MIT. See [LICENSE](LICENSE).
