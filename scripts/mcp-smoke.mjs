#!/usr/bin/env node
// MCP stdio duman testi (bagimlilik yok, ham JSON-RPC).
// Kullanim:
//   node scripts/mcp-smoke.mjs -- node mcp/index.js
//   node scripts/mcp-smoke.mjs --beklenen-arac 18 -- "dist/win-unpacked/DMC SQL Saglik.exe" "dist/win-unpacked/resources/mcp/index.js"
// "--" sonrasi: calistirilacak komut ve argumanlari. ELECTRON_RUN_AS_NODE=1 her zaman verilir
// (Node'da zararsiz, paketli EXE'de MCP modunu acar).
//
// Dogrulananlar:
//  1. initialize cevabi gelir, sunucu adi mssql-health
//  2. tools/list beklenen sayida arac verir ve tam_teshis icinde
//  3. SQL baglantisi yok / bos / bozuk yapilandirmada tam_teshis:
//     - surec cokmez (sonraki istek yine cevaplanir)
//     - "Belirgin bir sorun bulunmadi" DEMEZ
//     - ya hata olarak doner ya da okunamayan/tamamlanmamis kontrolu acikca belirtir

import { spawn } from "node:child_process";
import { pathToFileURL } from "node:url";

const BOS_ENV_ANAHTARLARI = [
  "MSSQL_CONNECTION_STRING", "MSSQL_SERVER", "MSSQL_PORT",
  "MSSQL_DATABASE", "MSSQL_USER", "MSSQL_PASSWORD",
];

// Baglanti olmayan senaryolar. Kapali yerel port: baglanti reddi hizlica doner.
export const SENARYOLAR = [
  { ad: "yapilandirma-yok", env: {} },
  { ad: "bozuk-baglanti-dizesi", env: { MSSQL_CONNECTION_STRING: "bu;gecerli=degil;;" } },
  { ad: "bos-baglanti-dizesi-degerleri", env: { MSSQL_CONNECTION_STRING: "Server=;Database=;User Id=;Password=;" } }, // parola-kapisi: sahte
  { ad: "ulasilamayan-sunucu", env: { MSSQL_SERVER: "127.0.0.1", MSSQL_PORT: "1", MSSQL_USER: "yok", MSSQL_PASSWORD: "yok" } }, // parola-kapisi: sahte
];

function temizEnv(ek) {
  const env = { ...process.env, ELECTRON_RUN_AS_NODE: "1" };
  for (const k of BOS_ENV_ANAHTARLARI) delete env[k];
  return { ...env, ...ek };
}

class Oturum {
  constructor(komut, args, env, zamanAsimiMs) {
    this.zamanAsimiMs = zamanAsimiMs;
    this.p = spawn(komut, args, { env, stdio: ["pipe", "pipe", "pipe"], windowsHide: true });
    this.tampon = "";
    this.bekleyen = new Map();
    this.sonId = 0;
    this.stderr = "";
    this.cikis = new Promise((res) => this.p.on("exit", (kod, sinyal) => res({ kod, sinyal })));
    this.p.on("error", (e) => this._hepsiniReddet(e));
    this.p.stderr.on("data", (d) => { this.stderr += d; });
    this.p.stdout.on("data", (d) => {
      this.tampon += d;
      let i;
      while ((i = this.tampon.indexOf("\n")) >= 0) {
        const satir = this.tampon.slice(0, i).trim();
        this.tampon = this.tampon.slice(i + 1);
        if (!satir) continue;
        let m;
        try { m = JSON.parse(satir); } catch { continue; }
        const b = this.bekleyen.get(m.id);
        if (b) { this.bekleyen.delete(m.id); clearTimeout(b.t); b.res(m); }
      }
    });
    this.p.on("exit", () => this._hepsiniReddet(new Error("Surec beklenmedik sekilde cikti. stderr: " + this.stderr.slice(-400))));
  }
  _hepsiniReddet(e) {
    for (const [, b] of this.bekleyen) { clearTimeout(b.t); b.rej(e); }
    this.bekleyen.clear();
  }
  istek(method, params) {
    const id = ++this.sonId;
    return new Promise((res, rej) => {
      const t = setTimeout(() => { this.bekleyen.delete(id); rej(new Error(`Zaman asimi: ${method}`)); }, this.zamanAsimiMs);
      this.bekleyen.set(id, { res, rej, t });
      this.p.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n");
    });
  }
  bildirim(method, params) {
    this.p.stdin.write(JSON.stringify({ jsonrpc: "2.0", method, params }) + "\n");
  }
  async kapat() {
    try { this.p.stdin.end(); } catch {}
    const bekle = new Promise((r) => setTimeout(() => r("zaman-asimi"), 5000));
    const s = await Promise.race([this.cikis, bekle]);
    if (s === "zaman-asimi") { this.p.kill(); await this.cikis; }
  }
}

async function baslat(komut, args, env, zamanAsimiMs) {
  const o = new Oturum(komut, args, env, zamanAsimiMs);
  const init = await o.istek("initialize", {
    protocolVersion: "2024-11-05",
    capabilities: {},
    clientInfo: { name: "mcp-smoke", version: "1.0.0" },
  });
  o.bildirim("notifications/initialized", {});
  return { o, init };
}

const metinAl = (m) => ((m.result && m.result.content) || []).map((c) => c.text || "").join("\n");

export async function calistir({ komut, args = [], beklenenArac = 18, zamanAsimiMs = 60000, log = () => {} }) {
  const hatalar = [];
  const sonuc = { araclar: 0, senaryolar: {} };

  // 1) initialize + tools/list
  {
    const { o, init } = await baslat(komut, args, temizEnv({}), zamanAsimiMs);
    try {
      const ad = init.result && init.result.serverInfo && init.result.serverInfo.name;
      if (ad !== "mssql-health") hatalar.push(`initialize: sunucu adi beklenen mssql-health degil: ${ad}`);
      const liste = await o.istek("tools/list", {});
      const araclar = (liste.result && liste.result.tools) || [];
      sonuc.araclar = araclar.length;
      log(`tools/list: ${araclar.length} arac`);
      if (araclar.length !== beklenenArac) hatalar.push(`tools/list: ${araclar.length} arac geldi, ${beklenenArac} bekleniyordu`);
      if (!araclar.some((t) => t.name === "tam_teshis")) hatalar.push("tools/list: tam_teshis yok");
    } finally { await o.kapat(); }
  }

  // 2) baglantisiz senaryolarda tam_teshis
  for (const s of SENARYOLAR) {
    const { o } = await baslat(komut, args, temizEnv(s.env), zamanAsimiMs);
    try {
      const c = await o.istek("tools/call", { name: "tam_teshis", arguments: {} });
      const metin = metinAl(c);
      const isError = !!(c.result && c.result.isError);
      sonuc.senaryolar[s.ad] = { isError, ilkSatir: metin.split("\n")[0].slice(0, 120) };
      log(`${s.ad}: isError=${isError} ozet="${metin.split("\n")[0].slice(0, 80)}"`);
      if (/Belirgin bir sorun bulunmad/i.test(metin)) hatalar.push(`${s.ad}: baglanti yokken "Belirgin bir sorun bulunmadi" dendi`);
      if (/\b0 kritik, 0 uyari/i.test(metin)) hatalar.push(`${s.ad}: baglanti yokken "0 kritik, 0 uyari" ozeti verildi`);
      if (!isError && !/okunamad|tamamlanmad|baglan|hata/i.test(metin)) {
        hatalar.push(`${s.ad}: sonuc ne hata ne de okunamayan kontrol belirtiyor`);
      }
      if (!metin.trim()) hatalar.push(`${s.ad}: bos cevap`);
      // surec ayakta mi: ikinci bir istek cevaplanmali
      const yine = await o.istek("tools/list", {});
      if (!(yine.result && yine.result.tools)) hatalar.push(`${s.ad}: tam_teshis sonrasi surec cevap vermiyor`);
    } catch (e) {
      hatalar.push(`${s.ad}: ${e.message}`);
    } finally { await o.kapat(); }
  }

  return { ok: hatalar.length === 0, hatalar, sonuc };
}

function argumanlariOku(argv) {
  const i = argv.indexOf("--");
  const oz = i >= 0 ? argv.slice(0, i) : [];
  const komutlu = i >= 0 ? argv.slice(i + 1) : [];
  let beklenenArac = 18;
  const k = oz.indexOf("--beklenen-arac");
  if (k >= 0) beklenenArac = Number(oz[k + 1]);
  return { beklenenArac, komut: komutlu[0], args: komutlu.slice(1) };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { beklenenArac, komut, args } = argumanlariOku(process.argv.slice(2));
  if (!komut) {
    console.error("Kullanim: node scripts/mcp-smoke.mjs [--beklenen-arac N] -- <komut> [arguman...]");
    process.exit(2);
  }
  const r = await calistir({ komut, args, beklenenArac, log: (m) => console.log("[smoke] " + m) });
  if (r.ok) { console.log(`[smoke] TAMAM: ${r.sonuc.araclar} arac, ${SENARYOLAR.length} baglantisiz senaryo`); process.exit(0); }
  for (const h of r.hatalar) console.error("[smoke] HATA: " + h);
  process.exit(1);
}
