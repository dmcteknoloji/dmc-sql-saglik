// Testler icin sahte "calistir(sorgu)" ve mssql benzeri hata uretici.

export function baglantiHatasi(msg = "Failed to connect to 10.0.0.9:1433 - Could not connect (sequence)") {
  const e = new Error(msg); e.name = "ConnectionError"; e.code = "ESOCKET"; return e;
}
export function izinHatasi(msg = "The user does not have permission to perform this action.") {
  const e = new Error(msg); e.name = "RequestError"; e.code = "EREQUEST"; e.number = 297; return e;
}
export function zamanAsimi(msg = "Timeout: Request failed to complete in 10000ms") {
  const e = new Error(msg); e.name = "RequestError"; e.code = "ETIMEOUT"; return e;
}
export function sorguHatasi(msg = "Invalid column name 'x'.") {
  const e = new Error(msg); e.name = "RequestError"; e.code = "EREQUEST"; e.number = 207; return e;
}

// Sorgu metnindeki ayirt edici parcalara gore cevap verir. deger: satirlar dizisi ya da firlatilacak Error
const ANAHTARLAR = {
  izin: "HAS_PERMS_BY_NAME",
  sunucu: "SERVERPROPERTY('MachineName')",
  blocking: "blocking_session_id<>0",
  disk: "dm_os_volume_stats",
  eksik_index: "dm_db_missing_index_group_stats",
  konfig: "sys.configurations",
  transaction: "dm_tran_database_transactions",
  bekleme: "dm_os_wait_stats",
  yedek: "msdb.dbo.backupset",
};

export const TEMIZ = {
  izin: [{ vss: 1, vsps: 1 }],
  sunucu: [{ makine: "SQL01", edition: "Enterprise", surum: "16.0.4000", uptime: 480, db: 12, offline: 0 }],
  blocking: [{ n: 0 }],
  disk: [{ bos: 62.5 }],
  eksik_index: [{ n: 0 }],
  konfig: [{ n: 0 }],
  transaction: [{ n: 0 }],
  bekleme: [{ tur: "PAGEIOLATCH_SH", yuzde: 12.5 }],
  yedek: [
    { veritabani: "HEPIYI", kurtarma_modeli: "FULL", ag_uyesi: 0, tercih_edilen_replika: 1, eslesme: "family_guid",
      son_full: new Date(), son_diff: null, son_log: null, full_kac_saat_once: 3, kayit_sayisi: 5, msdb_gecmis_gun: 40 },
  ],
};

export function sahte(degisiklik = {}) {
  const harita = { ...TEMIZ, ...degisiklik };
  const cagrilar = [];
  const calistir = async (sorgu) => {
    cagrilar.push(sorgu);
    for (const [ad, parca] of Object.entries(ANAHTARLAR)) {
      if (sorgu.includes(parca)) {
        const v = harita[ad];
        if (v instanceof Error) throw v;
        return v;
      }
    }
    throw new Error("sahte-sql: taninmayan sorgu: " + sorgu.slice(0, 60));
  };
  calistir.cagrilar = cagrilar;
  return calistir;
}
