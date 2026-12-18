// One shop's settings, the form that changes them, and the snippet that carries them to the shop's pages.

export interface Settings {
  // The shop's formhint API key (pk_…), bound on formhint.com to the shop's domains. "" until the shop adds one.
  key: string;
  // Notes when street, house number, postcode and city don't fit together.
  warnings: boolean;
  // The checks when a field is left.
  email: boolean;
  disposable: boolean;
  phone: boolean;
  names: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  key: "",
  warnings: true,
  email: true,
  disposable: false,
  phone: true,
  names: true,
};

const KEY = /^pk_[A-Za-z0-9_-]{8,61}$/;
const SWITCHES = ["warnings", "email", "disposable", "phone", "names"] as const;

// Settings stored as JSON, with the defaults for anything missing or of the wrong type.
export function readSettings(json: string): Settings {
  let stored: Record<string, unknown> = {};
  try {
    const parsed: unknown = JSON.parse(json);
    if (parsed && typeof parsed === "object") stored = parsed as Record<string, unknown>;
  } catch {
    // Unreadable: the defaults.
  }
  const settings = { ...DEFAULT_SETTINGS };
  if (typeof stored.key === "string" && (stored.key === "" || KEY.test(stored.key))) settings.key = stored.key;
  for (const name of SWITCHES) if (typeof stored[name] === "boolean") settings[name] = stored[name];
  return settings;
}

export type FormResult = { settings: Settings; error: "" } | { settings: Settings; error: "key" };

// The settings form as sent: a checkbox is on when it is in the form. A key that can't be formhint's is refused
// and the shop keeps its previous one.
export function parseForm(form: FormData, previous: Settings): FormResult {
  const key = String(form.get("key") ?? "").trim();
  const settings: Settings = { ...previous, key };
  for (const name of SWITCHES) settings[name] = form.get(name) === "on";
  if (key !== "" && !KEY.test(key)) return { settings: { ...settings, key: previous.key }, error: "key" };
  return { settings, error: "" };
}

// The shop's part of the add-on: a script in the page header that the add-on's shared script reads
// (storefront/formhint-shoptet.js). JSON in a script element: "<" is escaped so no value can end the element.
export function snippet(settings: Settings, api: string): string {
  const config = {
    key: settings.key,
    api,
    warnings: settings.warnings,
    checks: { email: settings.email, disposable: settings.disposable, phone: settings.phone, names: settings.names },
  };
  const json = JSON.stringify(config)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
  return `<script>window.formhintShoptet=${json};</script>`;
}
