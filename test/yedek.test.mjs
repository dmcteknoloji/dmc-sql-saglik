// Ortak yedek degerlendirme kurali (issue #6)
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { YEDEK_SORGUSU, yedekDegerlendir, FULL_UYARI_SAAT, GECMIS_KISA_GUN } = require("../mcp/lib/yedek.cjs");

function satir(o) {
  return {
    veritabani: "DB1", kurtarma_modeli: "FULL", ag_uyesi: 0, tercih_edilen_replika: 1, eslesme: "family_guid",
    son_full: new Date(), son_diff: null, son_log: null, full_kac_saat_once: 2, kayit_sayisi: 3, msdb_gecmis_gun: 90,
    ...o,
  };
}

test("taze full: bulgu yok, en eski kaydi dolu", () => {
  const r = yedekDegerlendir([satir({ full_kac_saat_once: 5 }), satir({ veritabani: "DB2", full_kac_saat_once: 20 })]);
  assert.deepEqual(r.bulgular, []);
  assert.equal(r.kapsam, 2);
  assert.deepEqual(r.enEski, { db: "DB2", saat: 20 });
});

test("esik tam sinirda (24 saat) uyari vermez, 25 saat verir", () => {
  assert.equal(FULL_UYARI_SAAT, 24);
  assert.equal(yedekDegerlendir([satir({ full_kac_saat_once: 24 })]).bulgular.length, 0);
  const r = yedekDegerlendir([satir({ full_kac_saat_once: 25 })]);
  assert.equal(r.bulgular[0].s, 1);
  assert.equal(r.bulgular[0].tur, "eski");
});

test("uzun gecmisli msdb'de full kaydi yok: KRITIK, gun sayisi mesajda", () => {
  const r = yedekDegerlendir([satir({ son_full: null, full_kac_saat_once: null, kayit_sayisi: 0, msdb_gecmis_gun: 45 })]);
  assert.equal(r.bulgular[0].s, 0);
  assert.equal(r.bulgular[0].tur, "kayitsiz");
  assert.match(r.bulgular[0].t, /Son 45 gunluk yerel msdb gecmisinde FULL yedek kaydi yok/);
});

test("temizlenmis/kisa msdb gecmisi: 'yedek yok' DENMEZ, uyari ve dogrulanamadi", () => {
  const r = yedekDegerlendir([satir({ son_full: null, kayit_sayisi: 0, msdb_gecmis_gun: GECMIS_KISA_GUN - 1 })]);
  assert.equal(r.bulgular[0].s, 1);
  assert.equal(r.bulgular[0].tur, "kisa_gecmis");
  assert.doesNotMatch(r.bulgular[0].t, /FULL yedek kaydi yok:|OLMAYAN/);
  assert.match(r.bulgular[0].t, /dogrulanamadi/);
});

test("msdb yedek gecmisi tamamen bos: hukum verilmez", () => {
  const r = yedekDegerlendir([satir({ son_full: null, kayit_sayisi: 0, msdb_gecmis_gun: null }), satir({ veritabani: "DB2", son_full: null, kayit_sayisi: 0, msdb_gecmis_gun: null })]);
  assert.equal(r.bulgular.length, 1);
  assert.equal(r.bulgular[0].tur, "gecmis_bos");
  assert.equal(r.bulgular[0].s, 1);
  assert.deepEqual(r.bulgular[0].dbler, ["DB1", "DB2"]);
});

test("AG: tercih edilen replika degil ve kayit yok: yalniz uyari, baska replikaya yonlendirir", () => {
  const r = yedekDegerlendir([satir({ ag_uyesi: 1, tercih_edilen_replika: 0, son_full: null, kayit_sayisi: 0, msdb_gecmis_gun: 120 })]);
  assert.equal(r.bulgular[0].s, 1);
  assert.equal(r.bulgular[0].tur, "ag_kayitsiz");
  assert.match(r.bulgular[0].t, /baska replika|tercih edilen replika/);
});

test("AG: tercih edilen replikada kayit yoksa KRITIK", () => {
  const r = yedekDegerlendir([satir({ ag_uyesi: 1, tercih_edilen_replika: 1, son_full: null, kayit_sayisi: 0, msdb_gecmis_gun: 120 })]);
  assert.equal(r.bulgular[0].s, 0);
});

test("AG: diger replikada eski kayit uyari olarak AG notuyla gelir", () => {
  const r = yedekDegerlendir([satir({ ag_uyesi: 1, tercih_edilen_replika: 0, full_kac_saat_once: 100 })]);
  assert.equal(r.bulgular[0].tur, "ag_eski");
  assert.equal(r.bulgular[0].s, 1);
});

test("yalniz diff/log kaydi var, full yok: kritik ve ayri aciklama", () => {
  const r = yedekDegerlendir([satir({ son_full: null, son_log: new Date(), kayit_sayisi: 7, msdb_gecmis_gun: 90 })]);
  assert.equal(r.bulgular[0].tur, "diff_log");
  assert.equal(r.bulgular[0].s, 0);
});

test("bulgular kritikten uyariya siralanir ve ayni turdekiler tek satirda toplanir", () => {
  const r = yedekDegerlendir([
    satir({ veritabani: "A", full_kac_saat_once: 50 }),
    satir({ veritabani: "B", son_full: null, kayit_sayisi: 0 }),
    satir({ veritabani: "C", son_full: null, kayit_sayisi: 0 }),
  ]);
  assert.deepEqual(r.bulgular.map((b) => b.s), [0, 1]);
  assert.deepEqual(r.bulgular[0].dbler, ["B", "C"]);
});

test("kullanici veritabani yoksa bos sonuc", () => {
  assert.deepEqual(yedekDegerlendir([]), { bulgular: [], kapsam: 0, enEski: null });
});

test("sorgu: family_guid ile eslesir, yalniz ONLINE ve snapshot olmayan kullanici DB'leri", () => {
  assert.match(YEDEK_SORGUSU, /b\.family_guid = rs\.family_guid/);
  assert.match(YEDEK_SORGUSU, /database_name = d\.name/);
  assert.match(YEDEK_SORGUSU, /state_desc = 'ONLINE'/);
  assert.match(YEDEK_SORGUSU, /source_database_id IS NULL/);
  assert.match(YEDEK_SORGUSU, /database_id > 4/);
  assert.match(YEDEK_SORGUSU, /fn_hadr_backup_is_preferred_replica/);
});
