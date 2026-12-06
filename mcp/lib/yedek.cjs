"use strict";
// Yedek durumu icin ORTAK kural: Hizli Tarama (main.js) ve MCP (karne + yedek_durumu) ayni
// sorguyu ve ayni degerlendirmeyi kullanir.
//
// Kural:
//  1. Kapsam: kullanici veritabanlari (database_id > 4), ONLINE, snapshot degil.
//     OFFLINE/RESTORING/RECOVERING veritabani yedek hukmune girmez.
//  2. Eslesme: msdb.dbo.backupset kaydi, veritabani ADI ve family_guid ile eslesir.
//     family_guid veritabani silinip ayni adla yeniden olusturulunca degisir, restore ile
//     ve AG replikalari arasinda korunur. Boylece ayni adli ESKI veritabaninin gecmisi
//     yeni veritabanina sayilmaz. family_guid okunamiyorsa (izin) yalniz ada gore eslesir
//     ve satirda eslesme = 'ad' yazar.
//  3. Yerel gecmis eksikse bu "yedek yok" diye soylenmez:
//     - msdb yedek gecmisi tamamen bos: hicbir hukum verilmez (uyari).
//     - msdb gecmisi 7 gunden kisa: hukum verilmez (uyari).
//     - AG uyesi ve bu replika yedek icin tercih edilen replika degil: kayit yoksa/eskiyse
//       yalniz uyari verilir, yedek baska replikada alinmis olabilir.
//     - Aksi halde son N gunluk yerel gecmiste full kaydi yoksa KRITIK.
//  4. Tazelik esigi: son FULL yedek 24 saatten eskiyse UYARI. LOG yedegi degerlendirilmez
//     (son_log yalnizca bilgi olarak listelenir).

const FULL_UYARI_SAAT = 24;
const GECMIS_KISA_GUN = 7;

const YEDEK_SORGUSU = `
  SELECT
    d.name                 AS veritabani,
    d.recovery_model_desc  AS kurtarma_modeli,
    CASE WHEN d.replica_id IS NULL THEN 0 ELSE 1 END AS ag_uyesi,
    CASE WHEN d.replica_id IS NULL THEN 1
         ELSE ISNULL(sys.fn_hadr_backup_is_preferred_replica(d.name), 0) END AS tercih_edilen_replika,
    CASE WHEN rs.family_guid IS NULL THEN 'ad' ELSE 'family_guid' END AS eslesme,
    MAX(CASE WHEN b.type = 'D' THEN b.backup_finish_date END) AS son_full,
    MAX(CASE WHEN b.type = 'I' THEN b.backup_finish_date END) AS son_diff,
    MAX(CASE WHEN b.type = 'L' THEN b.backup_finish_date END) AS son_log,
    DATEDIFF(HOUR, MAX(CASE WHEN b.type = 'D' THEN b.backup_finish_date END), GETDATE()) AS full_kac_saat_once,
    COUNT(b.backup_set_id) AS kayit_sayisi,
    DATEDIFF(DAY, (SELECT MIN(x.backup_start_date) FROM msdb.dbo.backupset x), GETDATE()) AS msdb_gecmis_gun
  FROM sys.databases d
  LEFT JOIN sys.database_recovery_status rs ON rs.database_id = d.database_id
  LEFT JOIN msdb.dbo.backupset b
         ON b.database_name = d.name
        AND (rs.family_guid IS NULL OR b.family_guid = rs.family_guid)
  WHERE d.database_id > 4
    AND d.state_desc = 'ONLINE'
    AND d.source_database_id IS NULL
  GROUP BY d.name, d.recovery_model_desc, d.replica_id, rs.family_guid
  ORDER BY CASE WHEN MAX(CASE WHEN b.type = 'D' THEN b.backup_finish_date END) IS NULL THEN 0 ELSE 1 END,
           full_kac_saat_once DESC, d.name;`;

function liste(adlar, en = 5) {
  const k = adlar.slice(0, en).join(", ");
  return adlar.length > en ? k + " (+" + (adlar.length - en) + ")" : k;
}

// satirlar: YEDEK_SORGUSU sonucu. Donus: { bulgular: [{ s, tur, t, dbler, ... }], kapsam, enEski }
//   tur: gecmis_bos | kayitsiz | diff_log | kisa_gecmis | ag_kayitsiz | eski | ag_eski
//   t: MCP icin ASCII metin; arayuz kendi Turkce metnini tur/dbler alanlarindan uretir
//   s: 0 kritik, 1 uyari
function yedekDegerlendir(satirlar) {
  const rows = satirlar || [];
  const sonuc = { bulgular: [], kapsam: rows.length, enEski: null };
  if (!rows.length) return sonuc;

  const gun = rows[0].msdb_gecmis_gun;
  if (gun == null) {
    sonuc.bulgular.push({
      s: 1,
      tur: "gecmis_bos",
      dbler: rows.map((r) => r.veritabani),
      t: "msdb yedek gecmisi bos, yedek durumu DOGRULANAMADI (yedekler baska sunucuda/aracta alinmis ya da gecmis temizlenmis olabilir)",
    });
    return sonuc;
  }

  const agBaska = (r) => Number(r.ag_uyesi) === 1 && Number(r.tercih_edilen_replika) === 0;
  const kayitsizAgBaska = [], yalnizDiffLog = [], kisaGecmis = [], kayitsiz = [], eski = [], eskiAgBaska = [];
  for (const r of rows) {
    if (r.son_full == null) {
      if (agBaska(r)) kayitsizAgBaska.push(r.veritabani);
      else if (Number(r.kayit_sayisi) > 0) yalnizDiffLog.push(r.veritabani);
      else if (Number(gun) < GECMIS_KISA_GUN) kisaGecmis.push(r.veritabani);
      else kayitsiz.push(r.veritabani);
    } else {
      const saat = Number(r.full_kac_saat_once);
      if (!sonuc.enEski || saat > sonuc.enEski.saat) sonuc.enEski = { db: r.veritabani, saat };
      if (saat > FULL_UYARI_SAAT) (agBaska(r) ? eskiAgBaska : eski).push({ db: r.veritabani, saat });
    }
  }
  const B = sonuc.bulgular;
  if (kayitsiz.length)
    B.push({ s: 0, tur: "kayitsiz", gun: Number(gun), dbler: kayitsiz, t: "Son " + gun + " gunluk yerel msdb gecmisinde FULL yedek kaydi yok: " + liste(kayitsiz) });
  if (yalnizDiffLog.length)
    B.push({ s: 0, tur: "diff_log", dbler: yalnizDiffLog, t: "FULL yedek kaydi yok, yalniz diff/log kaydi var: " + liste(yalnizDiffLog) });
  if (kisaGecmis.length)
    B.push({ s: 1, tur: "kisa_gecmis", gun: Number(gun), dbler: kisaGecmis, t: "Yerel msdb gecmisi kisa (" + gun + " gun), FULL yedek durumu dogrulanamadi: " + liste(kisaGecmis) });
  if (kayitsizAgBaska.length)
    B.push({
      s: 1,
      tur: "ag_kayitsiz",
      dbler: kayitsizAgBaska,
      t: "Bu replikada FULL yedek kaydi yok (AG uyesi, yedek tercih edilen replikada alinabilir; oradaki msdb'ye bakin): " + liste(kayitsizAgBaska),
    });
  if (eski.length)
    B.push({
      s: 1,
      tur: "eski",
      eskiler: eski,
      dbler: eski.map((x) => x.db),
      t: "Son FULL yedek " + FULL_UYARI_SAAT + " saatten eski: " + liste(eski.map((x) => x.db + " (" + x.saat + " sa)")),
    });
  if (eskiAgBaska.length)
    B.push({
      s: 1,
      tur: "ag_eski",
      eskiler: eskiAgBaska,
      dbler: eskiAgBaska.map((x) => x.db),
      t: "Bu replikadaki son FULL kaydi " + FULL_UYARI_SAAT + " saatten eski (AG: yedek baska replikada alinabilir): " + liste(eskiAgBaska.map((x) => x.db + " (" + x.saat + " sa)")),
    });
  B.sort((a, b) => a.s - b.s);
  return sonuc;
}

module.exports = { FULL_UYARI_SAAT, GECMIS_KISA_GUN, YEDEK_SORGUSU, yedekDegerlendir };
