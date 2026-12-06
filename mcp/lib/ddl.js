// eksik_index_create ciktisi: DDL onerisi KISALTILMADAN, kopyalanabilir kod blogunda verilir.
// (Genel tablo bicimleyici her hucreyi 120 karaktere kisaltir; bir CREATE INDEX icin bu yanlis.)
// Bu modul hicbir sey calistirmaz, yalniz metin uretir.

// Icerikteki en uzun backtick dizisinden bir fazla backtick: icerik cit blogunu kapatamaz
function cit(icerik) {
  const en = (icerik.match(/`+/g) || []).reduce((m, s) => Math.max(m, s.length), 0);
  return "`".repeat(Math.max(3, en + 1));
}

function tek(v) {
  return String(v == null ? "" : v).replace(/[\r\n]+/g, " ").trim();
}

// rows: { veritabani, etki, create_cumlesi }
export function ddlCikti(rows) {
  const liste = rows.filter((r) => r.create_cumlesi);
  if (!liste.length) return "_Kayit yok._";
  const ozet =
    "| # | veritabani | etki |\n| --- | --- | --- |\n" +
    liste.map((r, i) => `| ${i + 1} | ${tek(r.veritabani)} | ${tek(r.etki)} |`).join("\n");
  const govde = liste
    .map((r, i) => `-- ${i + 1}. ${tek(r.veritabani)} (etki ${tek(r.etki)})\n${String(r.create_cumlesi).trim()};`)
    .join("\n\n");
  const c = cit(govde);
  return (
    ozet +
    "\n\nKomutlar tam metin olarak asagidadir. Uygulama bunlari CALISTIRMAZ; incelemeden uretimde calistirmayin.\n\n" +
    c + "sql\n" + govde + "\n" + c
  );
}
