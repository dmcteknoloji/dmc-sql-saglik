"use strict";
// Tani (karne / hizli tarama) icin ortak hata siniflandirmasi.
// Amac: "okunamadi" durumunun nedenini dogru soylemek (izin mi, zaman asimi mi,
// sunucuya hic ulasilamadi mi) ve bunu "sorun yok" ile karistirmamak.

// SQL Server izin hatasi numaralari:
// 229 nesne izni, 230 kolon izni, 262 veritabani izni, 297 kullanici bu eylemi yapamaz,
// 300 VIEW SERVER STATE gibi sunucu izni, 371 login msdb vb. veritabanina erisemiyor,
// 916 veritabanina erisim yok, 15247 yetkisiz
const IZIN_NUMARALARI = new Set([229, 230, 262, 297, 300, 371, 916, 15247]);
const IZIN_METNI = /permission|does not have access|not able to access the database|VIEW (SERVER|DATABASE)( PERFORMANCE)? STATE|denied/i;

// tur: "baglanti" | "izin" | "zaman_asimi" | "hata"
function hataSinifla(e) {
  const mesaj = String((e && e.message) || e || "bilinmeyen hata");
  const ad = e && e.name;
  const kod = e && e.code;
  if (ad === "ConnectionError" || ["ESOCKET", "ELOGIN", "ECONNCLOSED", "ENOTOPEN", "ECONNRESET", "EINSTLOOKUP"].includes(kod)) {
    return { tur: "baglanti", mesaj };
  }
  if (kod === "ETIMEOUT") return { tur: "zaman_asimi", mesaj };
  if (IZIN_NUMARALARI.has(e && e.number) || IZIN_METNI.test(mesaj)) return { tur: "izin", mesaj };
  return { tur: "hata", mesaj };
}

// Kullaniciya gorunen kisa neden
function nedenMetni(tur) {
  switch (tur) {
    case "baglanti": return "sunucuya baglanilamadi";
    case "izin": return "izin yok";
    case "zaman_asimi": return "zaman asimi";
    default: return "sorgu hatasi";
  }
}

// VIEW SERVER STATE (SQL 2022+: VIEW SERVER PERFORMANCE STATE) yoksa dm_exec_requests gibi DMV'ler
// HATA VERMEZ, yalniz kendi oturumunu gosterir; sayim 0 cikar ve "temiz" gibi gorunur.
// Bu yuzden izin ayrica olculur.
const IZIN_SORGUSU =
  "SELECT CONVERT(int, ISNULL(HAS_PERMS_BY_NAME(NULL,NULL,'VIEW SERVER STATE'),0)) AS vss, CONVERT(int, ISNULL(HAS_PERMS_BY_NAME(NULL,NULL,'VIEW SERVER PERFORMANCE STATE'),0)) AS vsps";

const SUNUCU_DURUMU_MESAJI =
  "VIEW SERVER STATE (SQL 2022+: VIEW SERVER PERFORMANCE STATE) izni yok, DMV yalniz kendi oturumunuzu gosterir";

module.exports = { hataSinifla, nedenMetni, IZIN_SORGUSU, SUNUCU_DURUMU_MESAJI };
