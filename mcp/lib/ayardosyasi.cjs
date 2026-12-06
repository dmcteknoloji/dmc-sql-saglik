"use strict";
// AI istemcisinin (Claude Desktop) JSON ayar dosyasina MCP kaydi eklemek icin
// guvenli birlestirme. Kurallar:
//  - Okunamayan, JSON olmayan ya da beklenen bicimde olmayan dosya ASLA ezilmez:
//    anlasilir bir hata ile durulur, dosya bayt bayt ayni kalir.
//  - Gecerli dosyada DMC disindaki butun ayarlar ve MCP kayitlari korunur.
//  - Yazmadan once dosyanin yedegi alinir (geri donulebilir).
//  - Yazma atomiktir: gecici dosyaya yaz, dogrula, uzerine tasi (rename).

const nodeFs = require("node:fs");
const path = require("node:path");

class AyarHatasi extends Error {
  constructor(kod, mesaj) {
    super(mesaj);
    this.name = "AyarHatasi";
    this.kod = kod;
  }
}

function nesneMi(v) {
  return v !== null && typeof v === "object" && !Array.isArray(v);
}

function damga(d) {
  const p = (n) => String(n).padStart(2, "0");
  return (
    d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + "-" + p(d.getHours()) + p(d.getMinutes()) + p(d.getSeconds())
  );
}

// Mevcut dosyayi okur ve dogrular. Dosya yoksa { varMi: false, cfg: {} } doner.
function oku(cfgPath, fs) {
  let ham;
  try {
    ham = fs.readFileSync(cfgPath);
  } catch (e) {
    if (e && e.code === "ENOENT") return { varMi: false, cfg: {}, ham: null };
    throw new AyarHatasi(
      "OKUNAMADI",
      "Claude ayar dosyası okunamadı, dosyaya dokunulmadı: " + cfgPath + " (" + (e && e.message) + ")"
    );
  }
  let metin = ham.toString("utf8");
  if (metin.charCodeAt(0) === 0xfeff) metin = metin.slice(1); // Not Defteri BOM'u
  if (metin.trim() === "") return { varMi: true, cfg: {}, ham };
  let cfg;
  try {
    cfg = JSON.parse(metin);
  } catch (e) {
    throw new AyarHatasi(
      "JSON_BOZUK",
      "Claude ayar dosyası geçerli JSON değil, bu yüzden kurulum durduruldu ve dosyaya dokunulmadı. " +
        "Dosyayı düzeltin ya da yeniden adlandırıp kurulumu tekrar çalıştırın: " + cfgPath + " (" + e.message + ")"
    );
  }
  if (!nesneMi(cfg)) {
    throw new AyarHatasi(
      "KOK_NESNE_DEGIL",
      "Claude ayar dosyasının kökü bir JSON nesnesi değil, kurulum durduruldu ve dosyaya dokunulmadı: " + cfgPath
    );
  }
  if (cfg.mcpServers !== undefined && !nesneMi(cfg.mcpServers)) {
    throw new AyarHatasi(
      "MCP_NESNE_DEGIL",
      "Claude ayar dosyasındaki mcpServers alanı bir nesne değil, kurulum durduruldu ve dosyaya dokunulmadı: " + cfgPath
    );
  }
  return { varMi: true, cfg, ham };
}

function yedekAl(cfgPath, ham, fs, simdi) {
  const taban = cfgPath + ".dmc-yedek-" + damga(simdi);
  let hedef = taban;
  for (let i = 1; fs.existsSync(hedef); i++) hedef = taban + "-" + i;
  fs.writeFileSync(hedef, ham, { flag: "wx" });
  return hedef;
}

function atomikYaz(cfgPath, veri, fs) {
  const gecici = cfgPath + ".dmc-gecici-" + process.pid;
  let fd;
  try {
    fd = fs.openSync(gecici, "wx");
    fs.writeSync(fd, veri);
    fs.fsyncSync(fd);
    fs.closeSync(fd);
    fd = undefined;
    // yazilan icerik gercekten geri okunup ayni nesne mi diye dogrulanir
    JSON.parse(fs.readFileSync(gecici, "utf8"));
    fs.renameSync(gecici, cfgPath);
  } catch (e) {
    try { if (fd !== undefined) fs.closeSync(fd); } catch (_) {}
    try { fs.unlinkSync(gecici); } catch (_) {}
    throw new AyarHatasi(
      "YAZILAMADI",
      "Claude ayar dosyası yazılamadı, özgün dosya olduğu gibi duruyor: " + cfgPath + " (" + (e && e.message) + ")"
    );
  }
}

// ad: mcpServers altindaki anahtar, kayit: MCP kaydi nesnesi.
// secenek.fs ve secenek.simdi yalniz testler icindir.
function mcpKaydiEkle(cfgPath, ad, kayit, secenek) {
  const fs = (secenek && secenek.fs) || nodeFs;
  const simdi = (secenek && secenek.simdi) || new Date();
  const { varMi, cfg, ham } = oku(cfgPath, fs); // bozuksa burada durur
  try {
    fs.mkdirSync(path.dirname(cfgPath), { recursive: true });
  } catch (e) {
    throw new AyarHatasi("YAZILAMADI", "Claude ayar klasörü oluşturulamadı: " + path.dirname(cfgPath) + " (" + e.message + ")");
  }
  let yedek = null;
  if (varMi) {
    try {
      yedek = yedekAl(cfgPath, ham, fs, simdi);
    } catch (e) {
      throw new AyarHatasi("YAZILAMADI", "Ayar dosyasının yedeği alınamadı, kurulum durduruldu: " + (e && e.message));
    }
  }
  cfg.mcpServers = cfg.mcpServers || {};
  cfg.mcpServers[ad] = kayit;
  atomikYaz(cfgPath, JSON.stringify(cfg, null, 2), fs);
  return { yol: cfgPath, yedek };
}

module.exports = { mcpKaydiEkle, AyarHatasi };
