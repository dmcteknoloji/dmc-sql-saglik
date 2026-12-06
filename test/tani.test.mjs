import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { baglantiHatasi, izinHatasi, zamanAsimi, sorguHatasi } from "../test-destek/sahte-sql.mjs";

const require = createRequire(import.meta.url);
const { hataSinifla } = require("../mcp/lib/tani.cjs");

test("gercek mssql hata bicimleri dogru siniflanir", () => {
  assert.equal(hataSinifla(baglantiHatasi()).tur, "baglanti");
  assert.equal(hataSinifla(izinHatasi()).tur, "izin");
  assert.equal(hataSinifla(zamanAsimi()).tur, "zaman_asimi");
  assert.equal(hataSinifla(sorguHatasi()).tur, "hata");
});

test("ELOGIN baglanti sinifindadir, izin degil", () => {
  const e = new Error("Login failed for user 'x'."); e.name = "ConnectionError"; e.code = "ELOGIN";
  assert.equal(hataSinifla(e).tur, "baglanti");
});

test("izin hatasi mesaja gore de taninir (numarasiz)", () => {
  const e = new Error("The SELECT permission was denied on the object 'backupset', database 'msdb', schema 'dbo'.");
  e.name = "RequestError";
  assert.equal(hataSinifla(e).tur, "izin");
  const v = new Error("VIEW SERVER PERFORMANCE STATE permission was denied on object 'server', database 'master'."); v.name = "RequestError";
  assert.equal(hataSinifla(v).tur, "izin");
});

test("hata nesnesi olmayan deger de cokmez", () => {
  assert.equal(hataSinifla("duz metin").tur, "hata");
  assert.equal(hataSinifla(undefined).tur, "hata");
});
