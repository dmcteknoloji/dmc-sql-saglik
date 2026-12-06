// tam_teshis: Saglik Karnesi.
// Ilke: bir kontrol OKUNAMADIYSA bu "sorun yok" anlamina gelmez. Her kontrolun sonucu
// uc durumdan biridir: calisti (bulgu ya da temiz), okunamadi (neden belli).
// Karne, kac kontrolun calistigini ve hangilerinin okunamadigini acikca soyler;
// eksik taramada "belirgin sorun yok" denmez. Sunucuya hic ulasilamadiysa araci
// basarili bir karne degil, baglanti HATASI olarak doner.

import yedekMod from "./yedek.cjs";
import taniMod from "./tani.cjs";
import beklemeMod from "./bekleme.cjs";

const { YEDEK_SORGUSU, yedekDegerlendir } = yedekMod;
const { hataSinifla, nedenMetni, IZIN_SORGUSU, SUNUCU_DURUMU_MESAJI } = taniMod;

// Baskin bekleme: onemsiz beklemeler haric, tek bir tur toplam beklemenin bu yuzdesini asarsa uyari
export const BASKIN_BEKLEME_YUZDE = 40;
export const UZUN_TRANSACTION_SN = 60;

const SORGU = {
  sunucu:
    "SELECT CONVERT(varchar(128),SERVERPROPERTY('MachineName')) AS makine, CONVERT(varchar(64),SERVERPROPERTY('Edition')) AS edition, CONVERT(varchar(32),SERVERPROPERTY('ProductVersion')) AS surum, DATEDIFF(HOUR,si.sqlserver_start_time,GETDATE()) AS uptime, (SELECT COUNT(*) FROM sys.databases) AS db, (SELECT COUNT(*) FROM sys.databases WHERE state_desc<>'ONLINE') AS offline FROM sys.dm_os_sys_info si",
  blocking: "SELECT COUNT(*) AS n FROM sys.dm_exec_requests WHERE blocking_session_id<>0",
  disk:
    "SELECT MIN(CONVERT(decimal(5,1),100.0*vs.available_bytes/NULLIF(vs.total_bytes,0))) AS bos FROM sys.master_files mf CROSS APPLY sys.dm_os_volume_stats(mf.database_id,mf.file_id) vs",
  eksik_index: "SELECT COUNT(*) AS n FROM sys.dm_db_missing_index_group_stats",
  konfig:
    "SELECT SUM(CASE WHEN (name='cost threshold for parallelism' AND CONVERT(int,value_in_use)<25) OR (name='max degree of parallelism' AND CONVERT(int,value_in_use)=0) OR (name='max server memory (MB)' AND CONVERT(bigint,value_in_use)>=2147483647) OR (name='optimize for ad hoc workloads' AND CONVERT(int,value_in_use)=0) THEN 1 ELSE 0 END) AS n FROM sys.configurations",
  transaction:
    "SELECT COUNT(*) AS n FROM sys.dm_tran_database_transactions dt JOIN sys.dm_tran_session_transactions stx ON stx.transaction_id=dt.transaction_id WHERE dt.database_transaction_begin_time IS NOT NULL AND DATEDIFF(SECOND,dt.database_transaction_begin_time,GETDATE())>" + UZUN_TRANSACTION_SN,
  bekleme:
    "SELECT TOP 1 wait_type AS tur, CONVERT(decimal(5,1), 100.0*wait_time_ms/NULLIF(SUM(wait_time_ms) OVER(),0)) AS yuzde FROM sys.dm_os_wait_stats WHERE waiting_tasks_count > 0 AND wait_type NOT IN (" +
    beklemeMod.SQL_LISTESI +
    ") ORDER BY wait_time_ms DESC",
};

// Her kontrol: id, ad (karnede gorunen), sorgu, degerlendir(rows) -> bulgular [{s,t}]
// s: 0 kritik, 1 uyari
const KONTROLLER = [
  { id: "sunucu", ad: "sunucu bilgisi / online olmayan DB", sorgu: SORGU.sunucu,
    degerlendir: (rows) => { const h = rows[0] || {}; return h.offline > 0 ? [{ s: 0, t: h.offline + " veritabani ONLINE degil" }] : []; } },
  { id: "blocking", ad: "blocking", sorgu: SORGU.blocking, sunucuDurumuGerekir: true,
    degerlendir: (rows) => { const n = (rows[0] || {}).n; return n > 0 ? [{ s: 1, t: "Blocking: " + n + " oturum engellenmis" }] : []; } },
  { id: "yedek", ad: "yedek durumu", sorgu: YEDEK_SORGUSU,
    degerlendir: (rows) => yedekDegerlendir(rows).bulgular.map((b) => ({ s: b.s, t: b.t })) },
  { id: "disk", ad: "disk bos alan", sorgu: SORGU.disk,
    degerlendir: (rows) => {
      const bos = (rows[0] || {}).bos;
      if (bos == null) return [];
      if (bos < 15) return [{ s: 0, t: "Disk bos alani dusuk: %" + bos }];
      if (bos < 25) return [{ s: 1, t: "Disk bos alani azaliyor: %" + bos }];
      return [];
    } },
  { id: "eksik_index", ad: "eksik index", sorgu: SORGU.eksik_index,
    degerlendir: (rows) => { const n = (rows[0] || {}).n; return n > 0 ? [{ s: 1, t: n + " eksik index onerisi var (eksik_index_create ile alin)" }] : []; } },
  { id: "konfig", ad: "sunucu ayarlari", sorgu: SORGU.konfig,
    degerlendir: (rows) => { const n = (rows[0] || {}).n; return n > 0 ? [{ s: 1, t: n + " sunucu ayari best-practice disinda (konfig_denetimi ile bakin)" }] : []; } },
  { id: "transaction", ad: "uzun transaction", sorgu: SORGU.transaction, sunucuDurumuGerekir: true,
    degerlendir: (rows) => { const n = (rows[0] || {}).n; return n > 0 ? [{ s: 1, t: n + " uzun acik transaction (>" + UZUN_TRANSACTION_SN + "sn)" }] : []; } },
  { id: "bekleme", ad: "baskin bekleme", sorgu: SORGU.bekleme,
    degerlendir: (rows) => {
      const w = rows[0];
      return w && w.tur && w.yuzde >= BASKIN_BEKLEME_YUZDE
        ? [{ s: 1, t: "Baskin bekleme: " + w.tur + " (%" + w.yuzde + ", bekleme_istatistikleri ile bakin)" }]
        : [];
    } },
];

export const KONTROL_SAYISI = KONTROLLER.length;

// calistir(sorgu) -> satirlar (hata firlatabilir). Donus: { baglantiHatasi } ya da { sonuclar, ... }
export async function kontrolleriCalistir(calistir) {
  const sonuclar = [];
  let sunucuDurumuVar = true; // olculemezse engelleme
  try {
    const p = ((await calistir(IZIN_SORGUSU)) || [])[0] || {};
    sunucuDurumuVar = Number(p.vss) === 1 || Number(p.vsps) === 1;
  } catch (e) {
    const h = hataSinifla(e);
    // Bu sorgu hicbir izin istemez: basarisizsa kullanilabilir bir baglanti yoktur
    if (h.tur === "baglanti" || h.tur === "hata") return { baglantiHatasi: h.mesaj, sonuclar };
  }
  for (const k of KONTROLLER) {
    if (k.sunucuDurumuGerekir && !sunucuDurumuVar) {
      sonuclar.push({
        id: k.id, ad: k.ad, durum: "okunamadi", neden: "izin",
        mesaj: SUNUCU_DURUMU_MESAJI,
      });
      continue;
    }
    try {
      const rows = (await calistir(k.sorgu)) || [];
      sonuclar.push({ id: k.id, ad: k.ad, durum: "calisti", rows, bulgular: k.degerlendir(rows) });
    } catch (e) {
      const h = hataSinifla(e);
      sonuclar.push({ id: k.id, ad: k.ad, durum: "okunamadi", neden: h.tur, mesaj: h.mesaj });
      // Ilk kontrolde sunucuya ulasilamadiysa digerlerini denemenin anlami yok
      if (k.id === "sunucu" && h.tur === "baglanti") return { baglantiHatasi: h.mesaj, sonuclar };
    }
  }
  return { sonuclar };
}

// Sonuclardan karne metni. { metin, hata } doner: hata true ise arac isError doner.
export function karneMetni(r) {
  if (r.baglantiHatasi) {
    return {
      hata: true,
      metin:
        "### Saglik Karnesi — URETILEMEDI\n\n" +
        "SQL Server'a baglanilamadi, hicbir kontrol calismadi: " + r.baglantiHatasi + "\n\n" +
        "Bu bir 'sorun yok' sonucu DEGILDIR. Kontrol: sunucu adi/port, baglanti bilgileri, sunucu erisilebilir mi?",
    };
  }
  const S = r.sonuclar;
  const calisan = S.filter((x) => x.durum === "calisti");
  const okunamayan = S.filter((x) => x.durum === "okunamadi");
  if (!calisan.length) {
    return {
      hata: true,
      metin:
        "### Saglik Karnesi — URETILEMEDI\n\n" +
        "Hicbir kontrol okunamadi (" + S.length + "/" + S.length + "). Bu bir 'sorun yok' sonucu DEGILDIR.\n\n" +
        okunamayan.map((x) => "- " + x.ad + ": " + nedenMetni(x.neden) + " (" + x.mesaj + ")").join("\n"),
    };
  }

  const bulgular = [];
  for (const x of calisan) bulgular.push(...x.bulgular);
  bulgular.sort((a, b) => a.s - b.s);

  const sunucu = S.find((x) => x.id === "sunucu");
  const h = sunucu && sunucu.durum === "calisti" ? sunucu.rows[0] || {} : {};
  const ico = (x) => (x === 0 ? "⛔" : x === 1 ? "⚠" : "✓");
  const gun = h.uptime != null ? Math.floor(h.uptime / 24) + "g uptime" : "";
  const eksik = okunamayan.length > 0;

  let out = "### Saglik Karnesi — " + (h.makine || "? (sunucu bilgisi okunamadi)") + (eksik ? "  [TAMAMLANMADI]" : "") + "\n";
  out += (h.edition || "") + " " + (h.surum || "") + "  ·  " + gun + "  ·  " + (h.db == null ? "?" : h.db) + " DB\n";
  out += "Kapsam: " + S.length + " kontrolden " + calisan.length + " tanesi calisti" + (eksik ? ", " + okunamayan.length + " tanesi OKUNAMADI" : "") + ".\n\n";

  if (bulgular.length) out += bulgular.map((f) => ico(f.s) + " " + f.t).join("\n") + "\n";
  else if (!eksik) out += "✓ Belirgin bir sorun bulunmadi.\n";
  else out += "Calisan kontrollerde belirgin bir sorun bulunmadi.\n";

  if (eksik) {
    out += "\nOKUNAMAYAN kontroller (bu alanlar hakkinda bir sey SOYLENEMEZ):\n";
    out += okunamayan.map((x) => "? " + x.ad + ": " + nedenMetni(x.neden) + " — " + x.mesaj).join("\n") + "\n";
  }
  const temiz = calisan.filter((x) => x.bulgular.length === 0).map((x) => x.ad);
  if (temiz.length) out += "\nCalisti ve bulgu yok: " + temiz.join(", ") + ".\n";

  const kr = bulgular.filter((f) => f.s === 0).length, uy = bulgular.filter((f) => f.s === 1).length;
  out += "\nOzet: " + kr + " kritik, " + uy + " uyari, " + okunamayan.length + " okunamayan kontrol.";
  if (eksik) out += " Karne EKSIK: okunamayan alanlarin izni/baglantisi duzeltilip tekrar calistirilmali.";
  out += " Detay icin ilgili araci cagirin.";
  return { hata: false, metin: out };
}

export async function tamTeshis(calistir) {
  return karneMetni(await kontrolleriCalistir(calistir));
}
