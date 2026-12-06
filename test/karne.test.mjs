// tam_teshis: okunamayan kontroller "sorun yok" gibi gorunmemeli (issue #1)
import test from "node:test";
import assert from "node:assert/strict";
import { tamTeshis, KONTROL_SAYISI, BASKIN_BEKLEME_YUZDE } from "../mcp/lib/karne.js";
import { sahte, TEMIZ, baglantiHatasi, izinHatasi, zamanAsimi, sorguHatasi } from "../test-destek/sahte-sql.mjs";

const SORUN_YOK = /✓ Belirgin bir sorun bulunmadi/;

test("tum kontroller basarili: temiz karne, eksik isareti yok", async () => {
  const k = await tamTeshis(sahte());
  assert.equal(k.hata, false);
  assert.match(k.metin, SORUN_YOK);
  assert.match(k.metin, new RegExp(`${KONTROL_SAYISI} kontrolden ${KONTROL_SAYISI} tanesi calisti`));
  assert.doesNotMatch(k.metin, /OKUNAMADI|TAMAMLANMADI|EKSIK/);
  assert.match(k.metin, /0 kritik, 0 uyari, 0 okunamayan/);
  assert.match(k.metin, /SQL01/);
});

test("ulasilamayan sunucu: arac HATA doner, karne uretilmez, sorun yok denmez", async () => {
  const k = await tamTeshis(sahte({ izin: baglantiHatasi() }));
  assert.equal(k.hata, true);
  assert.match(k.metin, /baglanilamadi/);
  assert.match(k.metin, /Failed to connect/);
  assert.match(k.metin, /DEGILDIR/);
  assert.doesNotMatch(k.metin, SORUN_YOK);
});

test("ulasilamayan sunucu: baglanti hatasi ilk sorguda gelirse digerleri denenmez", async () => {
  const c = sahte({ izin: baglantiHatasi() });
  await tamTeshis(c);
  assert.equal(c.cagrilar.length, 1);
});

test("yapilandirma eksikse (baglanti bilgisi yok) hata doner", async () => {
  const yok = new Error("Baglanti yok: MSSQL_SERVER (ve MSSQL_USER/MSSQL_PASSWORD) ya da MSSQL_CONNECTION_STRING ortam degiskenlerini ver.");
  const k = await tamTeshis(sahte({ izin: yok }));
  assert.equal(k.hata, true);
  assert.match(k.metin, /Baglanti yok/);
});

test("tekil DMV izin hatasi: karne uretilir ama TAMAMLANMADI, sorun yok denmez", async () => {
  const k = await tamTeshis(sahte({ disk: izinHatasi() }));
  assert.equal(k.hata, false);
  assert.match(k.metin, /\[TAMAMLANMADI\]/);
  assert.match(k.metin, new RegExp(`${KONTROL_SAYISI} kontrolden ${KONTROL_SAYISI - 1} tanesi calisti, 1 tanesi OKUNAMADI`));
  assert.match(k.metin, /\? disk bos alan: izin yok/);
  assert.doesNotMatch(k.metin, SORUN_YOK);
  assert.match(k.metin, /1 okunamayan kontrol/);
  assert.match(k.metin, /EKSIK/);
  // calisan kontrollerin temiz oldugu ayrica soylenir
  assert.match(k.metin, /Calisti ve bulgu yok:.*blocking/);
});

test("tekil kontrol zaman asimi: neden zaman asimi olarak yazilir", async () => {
  const k = await tamTeshis(sahte({ yedek: zamanAsimi() }));
  assert.match(k.metin, /\? yedek durumu: zaman asimi/);
  assert.doesNotMatch(k.metin, /izin yok/);
});

test("baska sorgu hatasi: sorgu hatasi olarak ayri yazilir", async () => {
  const k = await tamTeshis(sahte({ konfig: sorguHatasi() }));
  assert.match(k.metin, /\? sunucu ayarlari: sorgu hatasi/);
});

test("bulgu varken okunamayan kontrol de ayri listelenir", async () => {
  const k = await tamTeshis(sahte({ blocking: [{ n: 3 }], eksik_index: izinHatasi() }));
  assert.match(k.metin, /⚠ Blocking: 3 oturum engellenmis/);
  assert.match(k.metin, /\? eksik index: izin yok/);
  assert.match(k.metin, /\[TAMAMLANMADI\]/);
});

test("tum kontroller okunamazsa arac HATA doner", async () => {
  const hepsi = {};
  for (const ad of Object.keys(TEMIZ)) if (ad !== "izin") hepsi[ad] = izinHatasi();
  const k = await tamTeshis(sahte(hepsi));
  assert.equal(k.hata, true);
  assert.match(k.metin, /Hicbir kontrol okunamadi \(8\/8\)/);
  assert.doesNotMatch(k.metin, SORUN_YOK);
});

test("sunucu durumu izni yoksa blocking ve transaction 'temiz' sayilmaz", async () => {
  const c = sahte({ izin: [{ vss: 0, vsps: 0 }] });
  const k = await tamTeshis(c);
  assert.match(k.metin, /\? blocking: izin yok/);
  assert.match(k.metin, /\? uzun transaction: izin yok/);
  assert.doesNotMatch(k.metin, SORUN_YOK);
  // bu iki sorgu hic calistirilmadi
  assert.ok(!c.cagrilar.some((q) => q.includes("blocking_session_id<>0")));
});

test("yalniz VIEW SERVER PERFORMANCE STATE (SQL 2022+) yeterli sayilir", async () => {
  const k = await tamTeshis(sahte({ izin: [{ vss: 0, vsps: 1 }] }));
  assert.doesNotMatch(k.metin, /OKUNAMADI/);
});

test("izin olculemezse (sorgu hatasi) blocking engellenmez", async () => {
  const k = await tamTeshis(sahte({ izin: sorguHatasi("HAS_PERMS_BY_NAME yok") }));
  // izin sorgusu 'hata' turunde basarisiz: kullanilabilir baglanti yok sayilir
  assert.equal(k.hata, true);
});

test("baskin bekleme kontrolu calisir ve esigin ustunde uyari verir", async () => {
  const yuksek = await tamTeshis(sahte({ bekleme: [{ tur: "LCK_M_X", yuzde: BASKIN_BEKLEME_YUZDE + 15 }] }));
  assert.match(yuksek.metin, /⚠ Baskin bekleme: LCK_M_X \(%55/);
  const dusuk = await tamTeshis(sahte({ bekleme: [{ tur: "LCK_M_X", yuzde: 10 }] }));
  assert.doesNotMatch(dusuk.metin, /Baskin bekleme/);
  assert.match(dusuk.metin, /baskin bekleme/); // "Calisti ve bulgu yok" listesinde
});

test("sunucu bilgisi okunamazsa baslikta '?' ve neden yazilir", async () => {
  const k = await tamTeshis(sahte({ sunucu: izinHatasi() }));
  assert.match(k.metin, /sunucu bilgisi okunamadi/);
  assert.match(k.metin, /\? sunucu bilgisi \/ online olmayan DB: izin yok/);
});

test("offline DB kritik bulgu olarak gelir", async () => {
  const s = [{ ...TEMIZ.sunucu[0], offline: 2 }];
  const k = await tamTeshis(sahte({ sunucu: s }));
  assert.match(k.metin, /⛔ 2 veritabani ONLINE degil/);
});
