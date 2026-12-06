// Musteri rehberi ve SQL betigi, kodla celismemeli.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const kok = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const oku = (p) => fs.readFileSync(path.join(kok, p), "utf8");
const rehber = oku("MUSTERI-KURULUM.md");
const betik = oku("docs/salt-okunur-hesap.sql");
const mcp = oku("mcp/index.js");

// Arac adlari ARAC_TANIMLARI icinden (name: "...," satirlari)
const araclar = [...mcp.matchAll(/^\s{4}name: "([a-z_]+)",$/gm)].map((m) => m[1]);

test("rehber 18 aracin hepsini veri tablosunda ya da metinde anar (surekli_izleme haric)", () => {
  assert.equal(araclar.length, 18);
  for (const a of araclar.filter((x) => x !== "surekli_izleme")) assert.ok(rehber.includes("`" + a + "`"), a);
});

test("rehber: Node.js kurulumu ve ayar dosyasini silme talimati yok", () => {
  assert.doesNotMatch(rehber, /nodejs\.org/i);
  assert.doesNotMatch(rehber, /ne yazıyorsa\s+\*{0,2}silin/i);
  assert.doesNotMatch(rehber, /olduğu gibi yapıştırın/);
});

test("rehber: veri sunucu ile bilgisayar arasinda kalir iddiasi yok, istemciye gidenler yazili", () => {
  assert.doesNotMatch(rehber, /dışarı çıkmaz/);
  assert.match(rehber, /İstemciye hangi veri gider/);
  assert.match(rehber, /MSSQL_SORGU_METNI_GIZLE/);
});

test("rehber: diger istemciler dogrulanmamis diye isaretli, releases/latest kullanilir", () => {
  assert.match(rehber, /ChatGPT, Gemini[^\n]*Doğrulanmamış/);
  assert.match(rehber, /releases\/latest/);
});

test("betik: surume gore iki izin, msdb backupset, parola bos, kalici sifre yok", () => {
  assert.match(betik, /VIEW SERVER PERFORMANCE STATE/);
  assert.match(betik, /VIEW SERVER STATE/);
  assert.match(betik, /GRANT SELECT ON OBJECT::dbo\.backupset/);
  assert.match(betik, /@Parola NVARCHAR\(128\) = N'';/);
});

test("rehberin anlattigi env degiskeni kodda gercekten okunuyor", () => {
  const kod = oku("mcp/lib/sorgu-metni.js");
  assert.ok(kod.includes("MSSQL_SORGU_METNI_GIZLE"));
});
