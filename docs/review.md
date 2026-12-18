# formhint add-on: information for Shoptet's review

What Shoptet asks for when an add-on is submitted for approval: setup instructions, the main use cases, and the API endpoints the add-on uses with their purpose and frequency.

## What the add-on does

formhint suggests streets as customers type their address in checkout step 2, at registration and in their account settings. A pick fills the postcode and the town, and the house number goes to the shop's house number field. When a field is left, a note points out a mistyped email domain (with the fix one click away), a phone number its country doesn't have, or a name that looks like keyboard mash. Notes never change what the customer typed and never block an order.

## Setup for a shop (step by step)

1. Install **formhint** from the add-on catalogue.
2. Open the add-on's settings (Add-ons → formhint → Settings). The page signs you in through Shoptet.
3. Create a free account at [formhint.com](https://formhint.com/register/), create an API key and add the shop's domain to it. The settings page shows which domain.
4. Paste the key into **API key**, choose the checks and press **Save**.
5. Open the shop, put a product in the cart and go to step 2 of the checkout. Type the start of a street, for example `vaclavske nam praha`, and pick a suggestion. The postcode and the town are filled in.

**Test credentials:** formhint gives the reviewers an API key that works on the partner test e-shop's domain: `pk_…` (sent with the submission).

## Main use cases (for the demo video)

1. **Street suggestions:** in checkout step 2, the street field lists matching streets with postcode and town. A pick fills the postcode and town, and the street's house numbers are offered next. Typing a number narrows them, and the pick goes into the house number field.
2. **Another shipping address:** the delivery address gets the same suggestions. Changing the billing country makes the suggestions follow it.
3. **Email typo:** `jan@gmial.com` shows "Neměli jste na mysli jan@gmail.com?". A click on the address puts it in.
4. **Phone and name:** a phone number its country can't have, and a name like `asdf asdf`, get a note.
5. **Settings:** turning the address notes or a check off takes effect in the shop within minutes. Without a key the add-on does nothing.

Screenshots: [checkout suggestions](images/checkout-suggestions.png), [email note](images/checkout-email.png), [settings page](images/settings-cs.png).

## Shoptet API endpoints

| Endpoint | Purpose | Frequency |
| --- | --- | --- |
| `POST https://<partner>.myshoptet.com/action/ApiOAuthServer/token` | The installation's OAuth access token, from the installation code | Once per installation |
| `GET https://<partner>.myshoptet.com/action/ApiOAuthServer/getAccessToken` | An API access token. It is stored and reused until it expires, so at most one is valid at a time | At installation, and when settings are saved more than 30 minutes after the last call |
| `GET /api/eshop` | The shop's name and address (shown on the settings page) and its OAuth server URL (to sign in the administrator) | Once per installation |
| `POST /api/webhooks/renew-signature-key` | The key to check the signature of the add-on's webhooks | Once per installation |
| `POST /api/template-include` | Writes the shop's settings (API key and checks, under 300 characters) into `common-header` | Each time the administrator saves the settings, and once when a shop with a key reinstalls |

The shop's own OAuth server (`basic_eshop` scope: `authorize`, `token`, `resource?method=getBasicEshop`) signs the administrator in to the settings page. This happens each time the settings are opened without a valid session (sessions last 2 hours).

**Webhooks received** (URLs set in the add-on settings): `addon:uninstall` deletes the shop's data. `addon:suspend` and `addon:terminate` pause the add-on. `addon:approve` resumes it. They are verified with `Shoptet-Webhook-Signature`.

**Not used:** orders, customers, products, or any other e-shop data.

## Frontend

- `storefront/formhint-shoptet.js` is the add-on's custom code, shared by all shops and served from Shoptet's CDN. It reads the shop's settings (`window.formhintShoptet`, from the template include). Without a key it stops. On pages with `#billStreet` or `#deliveryStreet` it loads `formhint-widget.js`.
- `storefront/formhint-widget.js` is the formhint widget, unminified, served from Shoptet's CDN.
- No requests go to e-shop URLs. The widget calls `https://api.formhint.com` only: while the customer types in the address fields, and when they leave a checked field.
- The scripts are tested in the Classic and Disco templates (`test/e2e/storefront.e2e.ts`). They rely on the field ids Shoptet renders in all templates, and Shoptet's own form validation still passes.

## Data and privacy

- The add-on's server stores per shop: the shop's id, name and address, the OAuth access token (encrypted), the webhook signature key (encrypted), the cached API access token (encrypted), the shop's OAuth server URL and the settings. All of it is deleted on `addon:uninstall`.
- What customers type is sent by their browser to the formhint API, which answers and doesn't store it. [Privacy policy](https://formhint.com/privacy/), [terms](https://formhint.com/terms/).
- Support: [formhint.com/contact](https://formhint.com/contact/).
