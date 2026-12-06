// eksik_index_create: DDL kisaltilmadan ve kopyalanabilir verilmeli (issue #4)
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ddlCikti } from "../mcp/lib/ddl.js";

const UZUN =
  "CREATE INDEX [IX_Siparis Detay_12] ON [HEPIYI_PROD].[dbo].[Siparis Detay] " +
  "([musteri_kimlik_numarasi], [urun_kategori_kodu], [siparis_durum_kodu], [teslimat_bolge_kodu]) " +
  "INCLUDE ([aciklama], [tutar], [kargo_firmasi])";

test("issue'daki 197 karakterlik uzunluktaki DDL tam gelir, ... ile bitmez", () => {
  assert.ok(UZUN.length > 197 - 30); // 120 sinirini asan ornek
  assert.ok(UZUN.length > 120);
  const cikti = ddlCikti([{ veritabani: "HEPIYI_PROD", etki: 123.4, create_cumlesi: UZUN }]);
  assert.ok(cikti.includes(UZUN + ";"), "tam komut ciktida olmali");
  assert.ok(!cikti.includes("..."), "kisaltma isareti olmamali");
});

test("her komut kendi satirinda, sql kod blogu icinde ve ; ile biter", () => {
  const cikti = ddlCikti([
    { veritabani: "A", etki: 2, create_cumlesi: "CREATE INDEX [i1] ON [A].[dbo].[t] ([x])" },
    { veritabani: "B", etki: 1, create_cumlesi: "CREATE INDEX [i2] ON [B].[dbo].[u] ([y]) INCLUDE ([z])" },
  ]);
  const m = cikti.match(/```sql\n([\s\S]*?)\n```/);
  assert.ok(m, "sql kod blogu olmali");
  const komutlar = m[1].split("\n").filter((l) => l.startsWith("CREATE INDEX"));
  assert.deepEqual(komutlar, [
    "CREATE INDEX [i1] ON [A].[dbo].[t] ([x]);",
    "CREATE INDEX [i2] ON [B].[dbo].[u] ([y]) INCLUDE ([z]);",
  ]);
});

test("bosluklu nesne adi koseli parantezli kalir", () => {
  const ddl = "CREATE INDEX [IX_Sipariş Detay_6] ON [s4_test].[dbo].[Sipariş Detay] ([müşteri kodu], [ürün kodu])";
  assert.ok(ddlCikti([{ veritabani: "s4_test", etki: 1, create_cumlesi: ddl }]).includes(ddl + ";"));
});

test("icerikte backtick varsa cit daha uzun olur, blok kapanmaz", () => {
  const ddl = "CREATE INDEX [a```b] ON [d].[dbo].[t] ([x])";
  const cikti = ddlCikti([{ veritabani: "d", etki: 1, create_cumlesi: ddl }]);
  assert.ok(cikti.includes("````sql\n"));
  assert.ok(cikti.trimEnd().endsWith("````"));
});

test("satir sonlari veritabani/etki basliginda komutu bolmez", () => {
  const cikti = ddlCikti([{ veritabani: "a\nDROP TABLE x", etki: 1, create_cumlesi: "CREATE INDEX [i] ON [a].[dbo].[t] ([x])" }]);
  assert.ok(!/^DROP TABLE x/m.test(cikti));
});

test("kayit yoksa bos mesaj", () => {
  assert.equal(ddlCikti([]), "_Kayit yok._");
  assert.equal(ddlCikti([{ veritabani: "a", etki: 1, create_cumlesi: null }]), "_Kayit yok._");
});

// SQL tarafi: indeks adi QUOTENAME ile uretilmeli (statik kontrol; canli dogrulama PR notunda)
test("eksik_index_create sorgusu indeks adini QUOTENAME ile uretir", () => {
  const kaynak = readFileSync(new URL("../mcp/index.js", import.meta.url), "utf8");
  const blok = kaynak.slice(kaynak.indexOf("eksik_index_create: `"), kaynak.indexOf("konfig_denetimi: `"));
  assert.match(blok, /QUOTENAME\('IX_'/);
  assert.doesNotMatch(blok, /'CREATE INDEX IX_'/);
});
