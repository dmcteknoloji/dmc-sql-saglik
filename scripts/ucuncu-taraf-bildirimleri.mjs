#!/usr/bin/env node
// Uretim bagimliliklarinin (kok ve mcp/) lisans bildirimini THIRD-PARTY-NOTICES.txt olarak uretir.
//   node scripts/ucuncu-taraf-bildirimleri.mjs          dosyayi yeniden yazar
//   node scripts/ucuncu-taraf-bildirimleri.mjs --kontrol  dosya guncel mi, lisanslar izinli mi bakar (yazmaz)
// Once iki agacta da `npm ci` calistirilmis olmali. Gelistirme bagimliliklari (electron,
// electron-builder) dahil degildir: Electron kendi LICENSE.electron.txt ve LICENSES.chromium.html
// dosyalarini paketle birlikte getirir.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const AGACLAR = [
  { ad: "Uygulama (kok)", dir: KOK },
  { ad: "Gomulu MCP motoru (mcp/)", dir: path.join(KOK, "mcp") },
];

// Bilinen, izinli (permissive) SPDX kimlikleri. Listede olmayan lisans kontrolde hata verir ve insan bakar.
export const IZINLI = new Set([
  "MIT", "ISC", "BSD-2-Clause", "BSD-3-Clause", "Apache-2.0", "0BSD", "BlueOak-1.0.0",
  "CC0-1.0", "Unlicense", "Python-2.0", "MIT-0", "CC-BY-4.0", "Zlib",
]);

const readJson = (p) => JSON.parse(fs.readFileSync(p, "utf8"));
const varMi = (p) => { try { fs.accessSync(p); return true; } catch { return false; } };

function paketBul(ad, baslangicDir, agacKok) {
  let d = baslangicDir;
  for (;;) {
    const p = path.join(d, "node_modules", ad);
    if (varMi(path.join(p, "package.json"))) return p;
    if (path.resolve(d) === path.resolve(agacKok)) return null;
    const ust = path.dirname(d);
    if (ust === d) return null;
    d = ust;
  }
}

export function lisansAdi(pj) {
  if (typeof pj.license === "string") return pj.license;
  if (pj.license && pj.license.type) return pj.license.type;
  if (Array.isArray(pj.licenses)) return pj.licenses.map((l) => l.type || l).join(" OR ");
  return "BELIRSIZ";
}

function lisansMetinleri(dir) {
  const ad = fs.readdirSync(dir).filter((f) => /^(licen[cs]e|copying|notice)([.-].*)?$/i.test(f)).sort();
  return ad
    .filter((f) => fs.statSync(path.join(dir, f)).isFile())
    .map((f) => ({ dosya: f, metin: fs.readFileSync(path.join(dir, f), "utf8").replace(/\r\n/g, "\n").trim() }));
}

export function topla(agaclar = AGACLAR) {
  const sonuc = new Map(); // "ad@surum" -> bilgi
  const eksik = [];
  for (const agac of agaclar) {
    const kokPj = readJson(path.join(agac.dir, "package.json"));
    const kuyruk = Object.keys({ ...kokPj.dependencies, ...kokPj.optionalDependencies })
      .map((ad) => ({ ad, from: agac.dir, opsiyonel: !!(kokPj.optionalDependencies || {})[ad] }));
    const gorulen = new Set();
    while (kuyruk.length) {
      const { ad, from, opsiyonel } = kuyruk.shift();
      const dir = paketBul(ad, from, agac.dir);
      if (!dir) { if (!opsiyonel) eksik.push(`${agac.ad}: ${ad} (node_modules'ta yok)`); continue; }
      const gercek = fs.realpathSync(dir);
      if (gorulen.has(gercek)) continue;
      gorulen.add(gercek);
      const pj = readJson(path.join(dir, "package.json"));
      const anahtar = `${pj.name}@${pj.version}`;
      if (!sonuc.has(anahtar)) {
        sonuc.set(anahtar, {
          ad: pj.name, surum: pj.version, lisans: lisansAdi(pj),
          depo: (pj.repository && (pj.repository.url || pj.repository)) || pj.homepage || "",
          metinler: lisansMetinleri(dir), agaclar: new Set(),
        });
      }
      sonuc.get(anahtar).agaclar.add(agac.ad);
      const pj2 = { ...pj.dependencies, ...pj.optionalDependencies };
      for (const alt of Object.keys(pj2)) kuyruk.push({ ad: alt, from: dir, opsiyonel: !!(pj.optionalDependencies || {})[alt] });
    }
  }
  const liste = [...sonuc.values()].sort((a, b) => (a.ad + a.surum).localeCompare(b.ad + b.surum));
  return { liste, eksik };
}

export function metinUret(liste, agaclar = AGACLAR) {
  const ozet = {};
  for (const p of liste) ozet[p.lisans] = (ozet[p.lisans] || 0) + 1;
  const satirlar = [];
  satirlar.push("DMC SQL Saglik - Ucuncu taraf lisans bildirimleri");
  satirlar.push("");
  satirlar.push("Bu dosya, kurucu paketine giren uretim bagimliliklarinin lisanslarini listeler.");
  satirlar.push("Elle duzenlemeyin. Yeniden uretmek icin: node scripts/ucuncu-taraf-bildirimleri.mjs");
  satirlar.push("Electron ve Chromium bildirimleri paketle birlikte gelen LICENSE.electron.txt ve");
  satirlar.push("LICENSES.chromium.html dosyalarindadir.");
  satirlar.push("");
  satirlar.push("Kapsanan agaclar: " + agaclar.map((a) => a.ad).join(", "));
  satirlar.push(`Paket sayisi: ${liste.length}`);
  satirlar.push("Lisans ozeti: " + Object.entries(ozet).sort().map(([k, v]) => `${k}=${v}`).join(", "));
  for (const p of liste) {
    satirlar.push("");
    satirlar.push("=".repeat(78));
    satirlar.push(`${p.ad}@${p.surum}`);
    satirlar.push(`Lisans: ${p.lisans}`);
    if (p.depo) satirlar.push(`Kaynak: ${String(p.depo).replace(/^git\+/, "")}`);
    satirlar.push("-".repeat(78));
    if (!p.metinler.length) satirlar.push("(Paket icinde ayri lisans dosyasi yok, lisans package.json'daki beyana dayanir.)");
    for (const m of p.metinler) { satirlar.push(`[${m.dosya}]`); satirlar.push(m.metin); }
  }
  return satirlar.join("\n") + "\n";
}

export function kontrolEt(liste, dosyaMetni) {
  const sorunlar = [];
  for (const p of liste) {
    if (!dosyaMetni.includes(`\n${p.ad}@${p.surum}\n`)) sorunlar.push(`bildirimde yok: ${p.ad}@${p.surum}`);
    const parcalar = p.lisans.replace(/[()]/g, "").split(/\s+(?:OR|AND)\s+/);
    if (!parcalar.some((l) => IZINLI.has(l.trim()))) sorunlar.push(`izinli listede olmayan lisans: ${p.ad}@${p.surum} (${p.lisans})`);
  }
  return sorunlar;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const hedef = path.join(KOK, "THIRD-PARTY-NOTICES.txt");
  const { liste, eksik } = topla();
  if (eksik.length) { console.error("Eksik bagimliliklar (npm ci calistirin):\n  " + eksik.join("\n  ")); process.exit(2); }
  if (process.argv.includes("--kontrol")) {
    const mevcut = varMi(hedef) ? fs.readFileSync(hedef, "utf8") : "";
    const sorunlar = kontrolEt(liste, mevcut);
    if (sorunlar.length) { console.error(sorunlar.join("\n")); process.exit(1); }
    console.log(`Tamam: ${liste.length} paket bildirimde, hepsi izinli lisansta.`);
  } else {
    fs.writeFileSync(hedef, metinUret(liste));
    console.log(`Yazildi: THIRD-PARTY-NOTICES.txt (${liste.length} paket)`);
  }
}
