"use strict";
// Hizli Tarama: her bolumun sonucu AYRI bir durumla doner, hata sessizce yutulmaz.
//   durum "olculdu"    -> veri var
//   durum "veri_yok"   -> sorgu calisti, satir donmedi
//   durum "okunamadi"  -> sorgu hata verdi (neden: izin | zaman_asimi | baglanti | hata)
// Ust duzey sonuc: { ok: true, eksik: bool, okunamayan: [bolum adlari], bolumler }

const { hataSinifla, IZIN_SORGUSU, SUNUCU_DURUMU_MESAJI } = require("./tani.cjs");
const { yedekDegerlendir } = require("./yedek.cjs");

// calistir(sorgu) -> satirlar (hata firlatabilir)
async function bolumOku(calistir, sorgu, ozel) {
  try {
    const rows = (await calistir(sorgu)) || [];
    if (ozel) return ozel(rows);
    return rows[0] ? { durum: "olculdu", veri: rows[0] } : { durum: "veri_yok" };
  } catch (e) {
    const h = hataSinifla(e);
    return { durum: "okunamadi", neden: h.tur, mesaj: h.mesaj };
  }
}

// sorgular: { health, blocking, missing, wait, backup, disk, tempdb } -> SQL metinleri
// sunucuDurumuGerekir: dm_exec_requests gibi izin yoksa sessizce 0 donen bolumler
const SUNUCU_DURUMU_BOLUMLERI = ["blocking"];

async function taramaYap(calistir, sorgular) {
  let sunucuDurumuVar = true;
  try {
    const p = ((await calistir(IZIN_SORGUSU)) || [])[0] || {};
    sunucuDurumuVar = Number(p.vss) === 1 || Number(p.vsps) === 1;
  } catch (e) {
    /* izin olculemedi: engelleme, bolumler kendi hatasini verir */
  }
  const adlar = Object.keys(sorgular);
  const sonuc = await Promise.all(
    adlar.map((ad) => {
      if (SUNUCU_DURUMU_BOLUMLERI.includes(ad) && !sunucuDurumuVar) {
        return Promise.resolve({ durum: "okunamadi", neden: "izin", mesaj: SUNUCU_DURUMU_MESAJI });
      }
      if (ad === "backup") {
        return bolumOku(calistir, sorgular[ad], (rows) => ({ durum: "olculdu", veri: yedekDegerlendir(rows) }));
      }
      return bolumOku(calistir, sorgular[ad]);
    })
  );
  const bolumler = {};
  adlar.forEach((ad, i) => { bolumler[ad] = sonuc[i]; });
  const okunamayan = adlar.filter((ad) => bolumler[ad].durum === "okunamadi");
  return { ok: true, eksik: okunamayan.length > 0, okunamayan, bolumler };
}

module.exports = { bolumOku, taramaYap };
