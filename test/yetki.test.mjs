import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { degerlendir, yetkiOlc, YETKI_SORGUSU, uyariMetni } = require("../lib/yetki.js");

const tam = { ana_surum: 16, vss: 1, vsps: 1, msdb_erisim: 1, backupset_select: 1 };

test("SQL 2022: yalniz VIEW SERVER PERFORMANCE STATE yeter", () => {
  const y = degerlendir({ ...tam, vss: 0 });
  assert.equal(y.tamam, true);
  assert.deepEqual(y.eksik, []);
});

test("SQL 2022: yalniz VIEW SERVER STATE yeter (VSPS'yi kapsar)", () => {
  assert.equal(degerlendir({ ...tam, vsps: 1, vss: 1 }).tamam, true);
});

test("SQL 2022: sunucu izni yoksa 2022 izin adi istenir", () => {
  const y = degerlendir({ ...tam, vss: 0, vsps: 0 });
  assert.equal(y.tamam, false);
  assert.equal(y.eksik[0].izin, "VIEW SERVER PERFORMANCE STATE");
});

test("SQL 2017: VIEW SERVER STATE istenir, vsps NULL gelir", () => {
  const y = degerlendir({ ana_surum: 14, vss: 0, vsps: null, msdb_erisim: 1, backupset_select: 1 });
  assert.equal(y.eksik[0].izin, "VIEW SERVER STATE");
  assert.equal(degerlendir({ ana_surum: 14, vss: 1, vsps: null, msdb_erisim: 1, backupset_select: 1 }).tamam, true);
});

test("SQL 2017: VSPS=1 gelse bile 2022 oncesinde tek basina yetmez", () => {
  assert.equal(degerlendir({ ana_surum: 15, vss: 0, vsps: 1, msdb_erisim: 1, backupset_select: 1 }).tamam, false);
});

test("msdb erisimi ya da backupset SELECT yoksa ayri eksik olarak raporlanir", () => {
  const a = degerlendir({ ...tam, msdb_erisim: 0, backupset_select: 0 });
  assert.deepEqual(a.eksik.map((e) => e.izin), ["msdb.dbo.backupset SELECT"]);
  const b = degerlendir({ ...tam, backupset_select: 0 });
  assert.equal(b.eksik.length, 1);
});

test("sunucu ve msdb birlikte eksikse ikisi de listelenir, uyari metni ikisini de soyler", () => {
  const y = degerlendir({ ...tam, vss: 0, vsps: 0, msdb_erisim: 0, backupset_select: 0 });
  const m = uyariMetni(y);
  assert.match(m, /VIEW SERVER PERFORMANCE STATE/);
  assert.match(m, /msdb\.dbo\.backupset SELECT/);
});

test("yetkiOlc: sahte pool ile tam izin, uyari metni bos", async () => {
  const pool = { request: () => ({ query: async () => ({ recordset: [tam] }) }) };
  const y = await yetkiOlc(pool);
  assert.equal(y.tamam, true);
  assert.equal(y.uyari, "");
});

test("yetkiOlc: sorgu hata verirse olculemedi isaretlenir, tamam gorunmez", async () => {
  const pool = { request: () => ({ query: async () => { throw new Error("boom"); } }) };
  const y = await yetkiOlc(pool);
  assert.equal(y.olculdu, false);
  assert.equal(y.tamam, false);
  assert.match(y.uyari, /ölçülemedi/);
});

test("yetki sorgusu dort izin gostergesini olcer", () => {
  for (const s of ["VIEW SERVER STATE", "VIEW SERVER PERFORMANCE STATE", "HAS_DBACCESS('msdb')", "msdb.dbo.backupset"])
    assert.ok(YETKI_SORGUSU.includes(s), s);
});
