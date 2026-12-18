// D1Store against SQLite with the real migration: D1 is SQLite, and node:sqlite runs the same SQL.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { deriveKeys } from "./crypto.ts";
import type { D1Database, D1PreparedStatement } from "./env.ts";
import { D1Store, newInstallation } from "./store.ts";

function d1(db: DatabaseSync): D1Database {
  return {
    prepare(query: string): D1PreparedStatement {
      let values: unknown[] = [];
      const statement: D1PreparedStatement = {
        bind(...bound: unknown[]) {
          values = bound;
          return statement;
        },
        async first<T>() {
          const row = db.prepare(query).get(...(values as never[]));
          return (row ? { ...row } : null) as T | null;
        },
        async run() {
          return db.prepare(query).run(...(values as never[]));
        },
      };
      return statement;
    },
  };
}

async function store(): Promise<{ store: D1Store; db: DatabaseSync }> {
  const db = new DatabaseSync(":memory:");
  db.exec(readFileSync(new URL("../migrations/0001_installations.sql", import.meta.url), "utf8"));
  return { store: new D1Store(d1(db), (await deriveKeys("a test secret that is long enough for the key")).tokens), db };
}

test("an installation is stored, read back and updated", async () => {
  const { store: installations } = await store();
  const installation = newInstallation(222651, "oauth-token-1", "https://shop.myshoptet.com/");
  await installations.put(installation);
  assert.deepEqual(await installations.get(222651), installation);

  installation.settings.key = "pk_abcdefghijklmnopqrstuvwx";
  installation.signatureKey = "61d1175f54c47dd67df14c17002a17b2";
  installation.status = "paused";
  installation.apiToken = "123456-a-token";
  installation.apiTokenExpires = 1_800_000;
  await installations.put(installation);
  assert.deepEqual(await installations.get(222651), installation);
  assert.equal(await installations.get(1), null);
});

test("tokens and the signature key are not stored in clear", async () => {
  const { store: installations, db } = await store();
  const installation = newInstallation(222651, "oauth-token-1", "https://shop.myshoptet.com/");
  installation.signatureKey = "61d1175f54c47dd67df14c17002a17b2";
  installation.apiToken = "123456-a-token";
  await installations.put(installation);
  const row = db.prepare("SELECT oauth_token, signature_key, api_token FROM installations").get() as Record<string, string>;
  for (const value of Object.values(row)) {
    assert.match(value, /^v1\./);
    assert.ok(!value.includes("oauth-token-1") && !value.includes("61d1175f") && !value.includes("123456"));
  }
});

test("an uninstalled shop is deleted", async () => {
  const { store: installations } = await store();
  await installations.put(newInstallation(222651, "oauth-token-1", ""));
  await installations.delete(222651);
  assert.equal(await installations.get(222651), null);
});
