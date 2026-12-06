// Hizli Tarama: basarisiz ve tamamlanmamis kontroller gorunmeli (issue #5)
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { izinHatasi, zamanAsimi, baglantiHatasi, TEMIZ } from "../test-destek/sahte-sql.mjs";

const require = createRequire(import.meta.url);
const { taramaYap } = require("../mcp/lib/tarama.cjs");
const Kartlar = require("../renderer/kartlar.js");

// main.js SCAN_Q ile ayni anahtarlar; sorgu metni yalniz sahte cevap secmek icin
const SORGULAR = {
  health: "SELECT makine FROM sys.dm_os_sys_info -- HEALTH",
  blocking: "SELECT COUNT(*) AS n FROM sys.dm_exec_requests -- BLOCKING",
  missing: "SELECT COUNT(*) AS n FROM sys.dm_db_missing_index_group_stats -- MISSING",
  wait: "SELECT TOP 1 wait_type FROM sys.dm_os_wait_stats -- WAIT",
  backup: "SELECT 1 FROM msdb.dbo.backupset -- BACKUP",
  disk: "SELECT TOP 1 disk FROM sys.dm_os_volume_stats -- DISK",
  tempdb: "SELECT 1 FROM tempdb.sys.dm_db_file_space_usage -- TEMPDB",
};

const CEVAP = {
  HEALTH: [{ makine: "SQL01", edition: "Enterprise", surum: "16.0", cpu: 8, uptime_saat: 100, db: 10, offline: 0 }],
  BLOCKING: [{ n: 0 }],
  MISSING: [{ n: 4 }],
  WAIT: [{ tur: "CXPACKET", yuzde: 18.2 }],
  BACKUP: TEMIZ.yedek,
  DISK: [{ disk: "D:\\", bos_yuzde: 55 }],
  TEMPDB: [{ toplam_mb: 8192 }],
};

function sahte(hatalar = {}, izin = [{ vss: 1, vsps: 1 }]) {
  return async (sorgu) => {
    if (sorgu.includes("HAS_PERMS_BY_NAME")) return izin;
    const anahtar = Object.keys(CEVAP).find((k) => sorgu.includes("-- " + k));
    if (hatalar[anahtar]) throw hatalar[anahtar];
    return CEVAP[anahtar];
  };
}

const metin = (r) => Kartlar.kartlariUret(r).kartlar.map((k) => `${k.durum}|${k.lbl}|${k.val}`).join("\n");

test("tum kontroller basarili: eksik degil, uyari yok", async () => {
  const r = await taramaYap(sahte(), SORGULAR);
  assert.equal(r.ok, true);
  assert.equal(r.eksik, false);
  assert.deepEqual(r.okunamayan, []);
  const k = Kartlar.kartlariUret(r);
  assert.equal(k.uyari, null);
  assert.match(k.baslik, /SQL01/);
  assert.match(metin(r), /Disk boş alan \(D:\\\)\|%55/);
});

test("yalniz disk kontrolu basarisiz: disk karti OKUNAMADI, tarama eksik isaretli", async () => {
  const r = await taramaYap(sahte({ DISK: izinHatasi() }), SORGULAR);
  assert.equal(r.eksik, true);
  assert.deepEqual(r.okunamayan, ["disk"]);
  assert.equal(r.bolumler.disk.neden, "izin");
  const k = Kartlar.kartlariUret(r);
  assert.match(k.uyari, /Tarama eksik: 7 bölümden 1 tanesi okunamadı/);
  const disk = k.kartlar.find((c) => c.lbl === "Disk boş alan");
  assert.equal(disk.durum, "unk");
  assert.match(disk.val, /Okunamadı: izin yok/);
  // diger kartlar normal gorunur
  assert.match(metin(r), /warn\|Eksik index önerisi\|4/);
});

test("tum kontroller basarisiz: her bolum okunamadi, uyari 'sorun yok degildir' der", async () => {
  const hata = {};
  for (const k of Object.keys(CEVAP)) hata[k] = izinHatasi();
  const r = await taramaYap(sahte(hata, [{ vss: 0, vsps: 0 }]), SORGULAR);
  assert.equal(r.eksik, true);
  assert.equal(r.okunamayan.length, 7);
  const k = Kartlar.kartlariUret(r);
  assert.match(k.uyari, /Hiçbir bölüm okunamadı \(7\/7\)/);
  assert.match(k.uyari, /sorun yok” sonucu değildir/);
  assert.ok(k.kartlar.every((c) => c.durum === "unk"));
  assert.match(k.baslik, /Sunucu bilgisi okunamadı/);
});

test("yedek sorgusu zaman asimina ugradi: 'izin gerekli' DEGIL, zaman asimi yazilir", async () => {
  const r = await taramaYap(sahte({ BACKUP: zamanAsimi() }), SORGULAR);
  assert.equal(r.bolumler.backup.neden, "zaman_asimi");
  const kart = Kartlar.kartlariUret(r).kartlar.find((c) => c.lbl === "Yedek durumu");
  assert.match(kart.val, /zaman aşımına uğradı/);
  assert.doesNotMatch(kart.val, /izin/);
});

test("yedek sorgusu izin hatasi: msdb izni yok yazilir", async () => {
  const r = await taramaYap(sahte({ BACKUP: izinHatasi() }), SORGULAR);
  const kart = Kartlar.kartlariUret(r).kartlar.find((c) => c.lbl === "Yedek durumu");
  assert.match(kart.val, /msdb okuma izni yok/);
});

test("sunucu durumu izni yoksa blocking 0 diye gosterilmez", async () => {
  const r = await taramaYap(sahte({}, [{ vss: 0, vsps: 0 }]), SORGULAR);
  assert.equal(r.bolumler.blocking.durum, "okunamadi");
  assert.equal(r.bolumler.blocking.neden, "izin");
  assert.doesNotMatch(metin(r), /Blocking \(engellenen oturum\)\|\|✓/);
});

test("sorgu satir dondurmezse 'veri yok' denir, hata sayilmaz", async () => {
  const bos = sahte();
  const r = await taramaYap(async (q) => (q.includes("-- WAIT") ? [] : bos(q)), SORGULAR);
  assert.equal(r.bolumler.wait.durum, "veri_yok");
  assert.equal(r.eksik, false);
  assert.match(metin(r), /\|En çok bekleme\|Veri yok/);
});

test("baglanti kopmasi bolumde 'bağlantı koptu' olarak yazilir", async () => {
  const r = await taramaYap(sahte({ TEMPDB: baglantiHatasi() }), SORGULAR);
  assert.equal(r.bolumler.tempdb.neden, "baglanti");
  assert.match(metin(r), /tempdb boyutu\|Okunamadı: bağlantı koptu/);
});

test("yedek bulgulari kartlara yansir (kritik ve uyari ayri kartlar)", async () => {
  const yedek = [
    { ...TEMIZ.yedek[0], veritabani: "A", son_full: null, kayit_sayisi: 0, msdb_gecmis_gun: 60, full_kac_saat_once: null },
    { ...TEMIZ.yedek[0], veritabani: "B", full_kac_saat_once: 70 },
  ];
  const c = sahte();
  const r = await taramaYap(async (q) => (q.includes("-- BACKUP") ? yedek : c(q)), SORGULAR);
  const t = metin(r);
  assert.match(t, /bad\|Full yedek kaydı yok \(son 60 günlük msdb geçmişi\)\|A/);
  assert.match(t, /warn\|Son full yedek 24 saatten eski\|B 70 sa/);
});

test("kartlarda DB adi ve hata metni HTML olarak kacirilir", async () => {
  const yedek = [{ ...TEMIZ.yedek[0], veritabani: "<img src=x onerror=1>", full_kac_saat_once: 99 }];
  const c = sahte();
  const r = await taramaYap(async (q) => (q.includes("-- BACKUP") ? yedek : c(q)), SORGULAR);
  // kartlariUret ham metin doner, kacirma goruntuleme aninda renderer.js'te Kartlar.esc ile yapilir
  assert.equal(Kartlar.esc("<img src=x onerror=1>"), "&lt;img src=x onerror=1&gt;");
  assert.ok(Kartlar.kartlariUret(r).kartlar.some((k) => String(k.val).includes("<img")));
  const kaynak = readFileSync(new URL("../renderer/renderer.js", import.meta.url), "utf8");
  assert.match(kaynak, /E\(c\.lbl\)/);
  assert.match(kaynak, /E\(c\.val\)/);
  const bas = Kartlar.kartlariUret({ bolumler: { health: { durum: "olculdu", veri: { makine: "<b>x</b>", db: 1 } } }, okunamayan: [] }).baslik;
  assert.ok(!bas.includes("<b>x</b>"));
});
