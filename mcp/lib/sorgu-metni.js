// Sorgu metnini AI istemcisine gondermeme secenegi.
// MSSQL_SORGU_METNI_GIZLE=1 iken 'sorgu' sutunu istemciye gitmez.
// Sinir: yalnizca 'sorgu' sutununu maskeler; login, host, uygulama, veritabani adlari yine gider.

const GIZLENEN_ARACLAR = new Set(["aktif_sorgular_blocking", "pahali_sorgular"]);

export function gizlemeAcikMi(env = process.env) {
  return /^(1|true|evet|yes)$/i.test(String(env.MSSQL_SORGU_METNI_GIZLE || "").trim());
}

export function sorguMetniniMaskele(arac, rows, env = process.env) {
  if (!gizlemeAcikMi(env) || !GIZLENEN_ARACLAR.has(arac)) return rows;
  return rows.map((r) => ("sorgu" in r ? { ...r, sorgu: r.sorgu == null ? r.sorgu : "[gizlendi]" } : r));
}
