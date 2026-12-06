"use strict";
// Baglanti testinden ayri yetki olcumu. electron'a bagimli degil, testte pool taklit edilir.
// Not: HAS_PERMS_BY_NAME, bilinmeyen izin adinda (ornegin SQL 2017'de
// VIEW SERVER PERFORMANCE STATE) hata vermez, NULL doner.

const YETKI_SORGUSU = `
  SELECT
    CONVERT(int, PARSENAME(CONVERT(varchar(32), SERVERPROPERTY('ProductVersion')), 4)) AS ana_surum,
    HAS_PERMS_BY_NAME(NULL, NULL, 'VIEW SERVER STATE')              AS vss,
    HAS_PERMS_BY_NAME(NULL, NULL, 'VIEW SERVER PERFORMANCE STATE')  AS vsps,
    HAS_DBACCESS('msdb')                                            AS msdb_erisim,
    HAS_PERMS_BY_NAME('msdb.dbo.backupset', 'OBJECT', 'SELECT')     AS backupset_select;`;

function degerlendir(s) {
  const yeni = Number(s.ana_surum) >= 16; // SQL Server 2022 ve sonrasi
  const sunucuTamam = s.vss === 1 || (yeni && s.vsps === 1);
  const eksik = [];
  if (!sunucuTamam) {
    eksik.push({
      izin: yeni ? "VIEW SERVER PERFORMANCE STATE" : "VIEW SERVER STATE",
      kapsam: "sunucu",
      etki: "sunucu_sagligi, bekleme, bellek, disk, aktif sorgular ve diger DMV araclari calismaz",
    });
  }
  if (s.msdb_erisim !== 1 || s.backupset_select !== 1) {
    eksik.push({
      izin: "msdb.dbo.backupset SELECT",
      kapsam: "msdb",
      etki: "yedek durumu okunamaz (yedek_durumu araci ve karnedeki yedek kontrolu)",
    });
  }
  return {
    olculdu: true,
    tamam: eksik.length === 0,
    surum: Number.isFinite(Number(s.ana_surum)) ? Number(s.ana_surum) : null,
    eksik,
  };
}

// Sihirbazda gosterilen kullanici metni (Turkce karakterli). Bos string = uyari yok.
function uyariMetni(y) {
  if (!y.olculdu) return "Bağlantı var ama izinler ölçülemedi.";
  if (y.tamam) return "";
  return (
    "İzin eksik: " + y.eksik.map((e) => e.izin).join(", ") +
    ". Eksik izinle ilgili araçlar sonuç vermez (ayrıntı: MUSTERI-KURULUM.md)."
  );
}

function sonuc(y) {
  return { ...y, uyari: uyariMetni(y) };
}

async function yetkiOlc(pool) {
  try {
    const r = await pool.request().query(YETKI_SORGUSU);
    const row = r.recordset && r.recordset[0];
    if (!row) return sonuc({ olculdu: false, tamam: false, eksik: [], hata: "bos sonuc" });
    return sonuc(degerlendir(row));
  } catch (e) {
    return sonuc({ olculdu: false, tamam: false, eksik: [], hata: String(e && e.message ? e.message : e) });
  }
}

module.exports = { YETKI_SORGUSU, degerlendir, uyariMetni, yetkiOlc };
