// The settings page a shop's administrator opens from the Shoptet administration (Add-ons → formhint), in the
// administration's language. Plain HTML with inline styles: no script, no external file.
import type { Settings } from "./settings.ts";

export const LANGUAGES = ["cs", "sk", "hu", "en"] as const;
export type Language = (typeof LANGUAGES)[number];

interface Texts {
  title: string;
  intro: string;
  keyLabel: string;
  // {register}: link to the sign-up page; {domain}: the shop's domain.
  keyHelp: string;
  keyInvalid: string;
  noKey: string;
  paused: string;
  warningsHeading: string;
  warnings: string;
  warningsHelp: string;
  checksHeading: string;
  email: string;
  disposable: string;
  phone: string;
  names: string;
  save: string;
  saved: string;
  notPublished: string;
  help: string;
  openFromAdmin: string;
  notInstalled: string;
  tryLater: string;
  signInFailed: string;
  otherShop: string;
  expired: string;
}

const TEXTS: Record<Language, Texts> = {
  cs: {
    title: "formhint – našeptávač adres",
    intro:
      "Zákazníkům v pokladně, při registraci a v nastavení účtu našeptává ulice, doplní PSČ a obec a upozorní na překlepy v e-mailu, telefonu a jménu. Objednávku nikdy nezablokuje.",
    keyLabel: "API klíč",
    keyHelp: "Založte si zdarma účet na {register}, vytvořte klíč pro doménu {domain} a vložte ho sem.",
    keyInvalid: "Tohle není API klíč formhint: klíč začíná pk_. Ponechali jsme předchozí.",
    noKey: "Bez API klíče se návrhy v obchodě nezobrazují.",
    paused: "Doplněk je v tomto obchodě pozastavený. Nastavení se uloží a projeví se po jeho obnovení.",
    warningsHeading: "Adresa",
    warnings: "Upozornit, když ulice, číslo domu, PSČ a obec k sobě nesedí",
    warningsHelp: "Návrhy adres jsou vždy zapnuté. Poznámka nic nemění na tom, co zákazník napsal.",
    checksHeading: "Kontroly polí",
    email: "E-maily, na které nelze doručit poštu, a překlepy v doméně (gmial.com) s opravou na jedno kliknutí",
    disposable: "Také dočasné e-mailové adresy",
    phone: "Telefonní čísla, která v dané zemi nemohou existovat",
    names: "Jména a názvy firem, které vypadají jako náhodné klávesy, test nebo vzorové jméno",
    save: "Uložit",
    saved: "Uloženo. Změna se v obchodě projeví během pár minut.",
    notPublished: "Uloženo, ale Shoptet změnu zatím nepřevzal. Zkuste to prosím znovu za chvíli.",
    help: "Návod a podpora",
    openFromAdmin: "Nastavení otevřete z administrace Shoptetu: Doplňky → formhint.",
    notInstalled: "Doplněk formhint v tomto obchodě není nainstalovaný.",
    tryLater: "Instalace se ještě dokončuje. Zkuste to prosím znovu za minutu.",
    signInFailed: "Přihlášení přes Shoptet se nepodařilo. Otevřete nastavení znovu z administrace.",
    otherShop: "Jste přihlášeni do jiného obchodu, než ke kterému nastavení patří.",
    expired: "Platnost stránky vypršela. Otevřete nastavení znovu z administrace.",
  },
  sk: {
    title: "formhint – našepkávač adries",
    intro:
      "Zákazníkom v pokladni, pri registrácii a v nastaveniach účtu našepkáva ulice, doplní PSČ a obec a upozorní na preklepy v e-maile, telefóne a mene. Objednávku nikdy nezablokuje.",
    keyLabel: "API kľúč",
    keyHelp: "Založte si zadarmo účet na {register}, vytvorte kľúč pre doménu {domain} a vložte ho sem.",
    keyInvalid: "Toto nie je API kľúč formhint: kľúč začína pk_. Ponechali sme predchádzajúci.",
    noKey: "Bez API kľúča sa návrhy v obchode nezobrazujú.",
    paused: "Doplnok je v tomto obchode pozastavený. Nastavenia sa uložia a prejavia sa po jeho obnovení.",
    warningsHeading: "Adresa",
    warnings: "Upozorniť, keď ulica, číslo domu, PSČ a obec k sebe nesedia",
    warningsHelp: "Návrhy adries sú vždy zapnuté. Poznámka nič nemení na tom, čo zákazník napísal.",
    checksHeading: "Kontroly polí",
    email: "E-maily, na ktoré sa nedá doručiť pošta, a preklepy v doméne (gmial.com) s opravou na jedno kliknutie",
    disposable: "Aj dočasné e-mailové adresy",
    phone: "Telefónne čísla, ktoré v danej krajine nemôžu existovať",
    names: "Mená a názvy firiem, ktoré vyzerajú ako náhodné klávesy, test alebo vzorové meno",
    save: "Uložiť",
    saved: "Uložené. Zmena sa v obchode prejaví o pár minút.",
    notPublished: "Uložené, ale Shoptet zmenu zatiaľ neprevzal. Skúste to, prosím, znova o chvíľu.",
    help: "Návod a podpora",
    openFromAdmin: "Nastavenia otvorte z administrácie Shoptetu: Doplnky → formhint.",
    notInstalled: "Doplnok formhint v tomto obchode nie je nainštalovaný.",
    tryLater: "Inštalácia sa ešte dokončuje. Skúste to, prosím, znova o minútu.",
    signInFailed: "Prihlásenie cez Shoptet sa nepodarilo. Otvorte nastavenia znova z administrácie.",
    otherShop: "Ste prihlásení do iného obchodu, než ku ktorému nastavenia patria.",
    expired: "Platnosť stránky vypršala. Otvorte nastavenia znova z administrácie.",
  },
  hu: {
    title: "formhint – címkiegészítő",
    intro:
      "A pénztárban, a regisztrációnál és a fiókbeállításokban utcákat javasol a vásárlóknak, kitölti az irányítószámot és a települést, és jelzi az e-mail-cím, a telefonszám és a név elírásait. A rendelést soha nem akadályozza meg.",
    keyLabel: "API-kulcs",
    keyHelp: "Hozzon létre ingyenes fiókot a {register} oldalon, készítsen kulcsot a(z) {domain} domainhez, és illessze be ide.",
    keyInvalid: "Ez nem formhint API-kulcs: a kulcs pk_ előtaggal kezdődik. Az előzőt megtartottuk.",
    noKey: "API-kulcs nélkül a javaslatok nem jelennek meg az áruházban.",
    paused: "A bővítmény szüneteltetve van ebben az áruházban. A beállítások mentésre kerülnek, és a folytatás után lépnek életbe.",
    warningsHeading: "Cím",
    warnings: "Figyelmeztetés, ha az utca, a házszám, az irányítószám és a település nem illik össze",
    warningsHelp: "A címjavaslatok mindig be vannak kapcsolva. A megjegyzés semmit sem változtat azon, amit a vásárló beírt.",
    checksHeading: "Mezőellenőrzések",
    email: "E-mail-címek, amelyekre nem lehet levelet kézbesíteni, és elírt domainek (gmial.com) egy kattintásos javítással",
    disposable: "Az ideiglenes e-mail-címek is",
    phone: "Telefonszámok, amelyek az adott országban nem létezhetnek",
    names: "Nevek és cégnevek, amelyek véletlenszerű billentyűleütésnek, tesztnek vagy mintanévnek tűnnek",
    save: "Mentés",
    saved: "Mentve. A változás néhány percen belül megjelenik az áruházban.",
    notPublished: "Mentve, de a Shoptet még nem vette át a változást. Kérjük, próbálja újra egy kicsit később.",
    help: "Útmutató és támogatás",
    openFromAdmin: "A beállításokat a Shoptet adminisztrációjából nyissa meg: Bővítmények → formhint.",
    notInstalled: "A formhint bővítmény nincs telepítve ebben az áruházban.",
    tryLater: "A telepítés még folyamatban van. Kérjük, próbálja újra egy perc múlva.",
    signInFailed: "A Shoptet-bejelentkezés nem sikerült. Nyissa meg újra a beállításokat az adminisztrációból.",
    otherShop: "Egy másik áruházba van bejelentkezve, mint amelyhez a beállítások tartoznak.",
    expired: "Az oldal lejárt. Nyissa meg újra a beállításokat az adminisztrációból.",
  },
  en: {
    title: "formhint – address autocomplete",
    intro:
      "Suggests streets to customers at checkout, at registration and in their account settings, fills in the postcode and town, and points out typing mistakes in the email address, phone number and name. It never blocks an order.",
    keyLabel: "API key",
    keyHelp: "Create a free account at {register}, create a key for {domain} and paste it here.",
    keyInvalid: "This is not a formhint API key: a key starts with pk_. The previous key was kept.",
    noKey: "Without an API key, the shop shows no suggestions.",
    paused: "The add-on is paused in this shop. The settings are saved and apply once it is resumed.",
    warningsHeading: "Address",
    warnings: "Show a note when the street, house number, postcode and town don’t fit together",
    warningsHelp: "Address suggestions are always on. A note never changes what the customer typed.",
    checksHeading: "Field checks",
    email: "Email addresses that can’t receive mail, and mistyped domains (gmial.com), with the fix one click away",
    disposable: "Also throwaway email addresses",
    phone: "Phone numbers that can’t exist in their country",
    names: "Names and company names that look like keyboard mash, a test or a placeholder",
    save: "Save",
    saved: "Saved. The shop shows the change within a few minutes.",
    notPublished: "Saved, but Shoptet hasn’t taken the change yet. Please try again in a moment.",
    help: "Guide and support",
    openFromAdmin: "Open the settings from your Shoptet administration: Add-ons → formhint.",
    notInstalled: "The formhint add-on isn’t installed in this shop.",
    tryLater: "The installation is still finishing. Please try again in a minute.",
    signInFailed: "Signing in through Shoptet didn’t work. Open the settings again from the administration.",
    otherShop: "You are signed in to another shop than the one these settings belong to.",
    expired: "This page has expired. Open the settings again from the administration.",
  },
};

export function pickLanguage(value: string | null): Language {
  const code = (value ?? "").slice(0, 2).toLowerCase();
  return (LANGUAGES as readonly string[]).includes(code) ? (code as Language) : "en";
}

export function texts(language: Language): Texts {
  return TEXTS[language];
}

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

const STYLE = `
:root { color-scheme: light; }
body { margin: 0; font: 15px/1.55 system-ui, -apple-system, "Segoe UI", sans-serif; color: #1c1917; background: #f7f4ee; }
main { max-width: 680px; margin: 0 auto; padding: 32px 20px 48px; }
h1 { font-size: 24px; margin: 0 0 8px; letter-spacing: -0.01em; }
h2 { font-size: 16px; margin: 28px 0 10px; }
p { margin: 0 0 12px; color: #44403c; }
.card { background: #fffdf9; border: 1px solid #1c1917; border-radius: 12px; padding: 20px 22px; margin-top: 20px; }
label.field { display: block; font-weight: 600; margin-bottom: 6px; }
input[type=text] { width: 100%; box-sizing: border-box; font: inherit; padding: 9px 11px; border: 1px solid #78716c; border-radius: 6px; background: #fff; }
input[type=text]:focus, input[type=checkbox]:focus-visible, button:focus-visible { outline: 3px solid #fb923c; outline-offset: 2px; }
.help { font-size: 13px; color: #57534e; margin: 6px 0 0; }
.check { display: flex; gap: 10px; align-items: flex-start; margin: 8px 0; }
.check input { flex: none; margin-top: 4px; width: 16px; height: 16px; }
.nested { margin-left: 26px; }
button { font: inherit; font-weight: 600; padding: 10px 22px; border-radius: 6px; border: 1px solid #1c1917; background: #1c1917; color: #fff; cursor: pointer; margin-top: 22px; }
.notice { border-radius: 8px; padding: 10px 14px; margin: 16px 0 0; }
.ok { background: #dcfce7; color: #14532d; }
.warn { background: #ffedd5; color: #7c2d12; }
.error { background: #fee2e2; color: #7f1d1d; }
footer { margin-top: 28px; font-size: 13px; color: #57534e; }
a { color: #9a3412; }
`;

function layout(language: Language, body: string): string {
  const t = TEXTS[language];
  return `<!DOCTYPE html>
<html lang="${language}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${escapeHtml(t.title)}</title>
<style>${STYLE}</style>
</head>
<body>
<main>
<h1>${escapeHtml(t.title)}</h1>
${body}
<footer><a href="https://formhint.com/docs/" target="_blank" rel="noopener">${escapeHtml(t.help)}</a> · <a href="https://formhint.com/contact/" target="_blank" rel="noopener">formhint.com</a></footer>
</main>
</body>
</html>`;
}

export type Notice = "" | "saved" | "notPublished" | "keyInvalid";

export interface FormView {
  language: Language;
  eshopId: number;
  domain: string;
  settings: Settings;
  paused: boolean;
  csrf: string;
  notice: Notice;
}

function checkbox(name: string, label: string, on: boolean, nested = false): string {
  const id = `f-${name}`;
  return `<div class="check${nested ? " nested" : ""}"><input type="checkbox" id="${id}" name="${name}"${on ? " checked" : ""}><label for="${id}">${escapeHtml(label)}</label></div>`;
}

export function settingsForm(view: FormView): string {
  const t = TEXTS[view.language];
  const register = `<a href="https://formhint.com/register/" target="_blank" rel="noopener">formhint.com</a>`;
  const help = escapeHtml(t.keyHelp)
    .replace("{register}", register)
    .replace("{domain}", `<strong>${escapeHtml(view.domain || "…")}</strong>`);
  const notices: string[] = [];
  if (view.notice === "saved") notices.push(`<p class="notice ok" role="status">${escapeHtml(t.saved)}</p>`);
  if (view.notice === "notPublished") notices.push(`<p class="notice warn" role="status">${escapeHtml(t.notPublished)}</p>`);
  if (view.notice === "keyInvalid") notices.push(`<p class="notice error" role="alert">${escapeHtml(t.keyInvalid)}</p>`);
  if (view.paused) notices.push(`<p class="notice warn">${escapeHtml(t.paused)}</p>`);
  else if (!view.settings.key) notices.push(`<p class="notice warn">${escapeHtml(t.noKey)}</p>`);
  const s = view.settings;
  return layout(
    view.language,
    `<p>${escapeHtml(t.intro)}</p>
${notices.join("\n")}
<form class="card" method="post" action="/settings?eshopId=${view.eshopId}&amp;language=${view.language}">
<input type="hidden" name="csrf" value="${escapeHtml(view.csrf)}">
<label class="field" for="f-key">${escapeHtml(t.keyLabel)}</label>
<input type="text" id="f-key" name="key" value="${escapeHtml(s.key)}" placeholder="pk_…" autocomplete="off" spellcheck="false">
<p class="help">${help}</p>
<h2>${escapeHtml(t.warningsHeading)}</h2>
${checkbox("warnings", t.warnings, s.warnings)}
<p class="help">${escapeHtml(t.warningsHelp)}</p>
<h2>${escapeHtml(t.checksHeading)}</h2>
${checkbox("email", t.email, s.email)}
${checkbox("disposable", t.disposable, s.disposable, true)}
${checkbox("phone", t.phone, s.phone)}
${checkbox("names", t.names, s.names)}
<button type="submit">${escapeHtml(t.save)}</button>
</form>`,
  );
}

export type Message = "openFromAdmin" | "notInstalled" | "tryLater" | "signInFailed" | "otherShop" | "expired";

export function messagePage(language: Language, message: Message): string {
  return layout(language, `<p class="notice warn">${escapeHtml(TEXTS[language][message])}</p>`);
}
