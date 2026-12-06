// Kurulum, gecersiz Claude ayar dosyasinin ustune yazmamali (issue #2)
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { mcpKaydiEkle, AyarHatasi } = require("../mcp/lib/ayardosyasi.cjs");

const KAYIT = { command: "C:\\app.exe", args: ["C:\\mcp\\index.js"], env: { ELECTRON_RUN_AS_NODE: "1", MSSQL_SERVER: "s" } };

function gecici() {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "saglik-ayar-"));
  return { dir: d, dosya: path.join(d, "Claude", "claude_desktop_config.json") };
}
function yaz(t, icerik) {
  fs.mkdirSync(path.dirname(t.dosya), { recursive: true });
  fs.writeFileSync(t.dosya, icerik);
}
function klasorOgeleri(t) {
  return fs.readdirSync(path.dirname(t.dosya)).sort();
}

const GECERLI = JSON.stringify(
  {
    theme: "dark",
    globalShortcut: "Ctrl+Space",
    mcpServers: { baska: { command: "npx", args: ["-y", "baska-mcp"], env: { X: "1" } } },
  },
  null,
  2
);

test("dosya yoksa klasor ve dosya olusur, yedek yok", () => {
  const t = gecici();
  const r = mcpKaydiEkle(t.dosya, "mssql-health", KAYIT);
  assert.equal(r.yedek, null);
  assert.deepEqual(JSON.parse(fs.readFileSync(t.dosya, "utf8")), { mcpServers: { "mssql-health": KAYIT } });
  assert.deepEqual(klasorOgeleri(t), ["claude_desktop_config.json"]);
});

test("gecerli dosyada DMC disindaki ayarlar ve MCP kayitlari korunur, yedek bayt bayt ayni", () => {
  const t = gecici();
  yaz(t, GECERLI);
  const r = mcpKaydiEkle(t.dosya, "mssql-health", KAYIT);
  const yeni = JSON.parse(fs.readFileSync(t.dosya, "utf8"));
  const eski = JSON.parse(GECERLI);
  assert.equal(yeni.theme, "dark");
  assert.equal(yeni.globalShortcut, "Ctrl+Space");
  assert.deepEqual(yeni.mcpServers.baska, eski.mcpServers.baska);
  assert.deepEqual(yeni.mcpServers["mssql-health"], KAYIT);
  assert.equal(fs.readFileSync(r.yedek, "utf8"), GECERLI);
  // gecici dosya kalmadi
  assert.equal(klasorOgeleri(t).filter((n) => n.includes("gecici")).length, 0);
});

test("mevcut mssql-health kaydi degistirilir, digerleri korunur", () => {
  const t = gecici();
  yaz(t, JSON.stringify({ mcpServers: { "mssql-health": { command: "eski" }, baska: { command: "x" } } }));
  mcpKaydiEkle(t.dosya, "mssql-health", KAYIT);
  const yeni = JSON.parse(fs.readFileSync(t.dosya, "utf8"));
  assert.deepEqual(yeni.mcpServers["mssql-health"], KAYIT);
  assert.deepEqual(yeni.mcpServers.baska, { command: "x" });
});

test("ikinci kurulum onceki yedegi ezmez", () => {
  const t = gecici();
  yaz(t, GECERLI);
  const an = new Date(2026, 11, 6, 10, 0, 0);
  const r1 = mcpKaydiEkle(t.dosya, "mssql-health", KAYIT, { simdi: an });
  const r2 = mcpKaydiEkle(t.dosya, "mssql-health", KAYIT, { simdi: an });
  assert.notEqual(r1.yedek, r2.yedek);
  assert.equal(fs.readFileSync(r1.yedek, "utf8"), GECERLI);
});

test("UTF-8 BOM'lu gecerli dosya kabul edilir", () => {
  const t = gecici();
  yaz(t, "\ufeff" + GECERLI);
  mcpKaydiEkle(t.dosya, "mssql-health", KAYIT);
  assert.equal(JSON.parse(fs.readFileSync(t.dosya, "utf8")).theme, "dark");
});

test("bos dosya kabul edilir ve yedeklenir", () => {
  const t = gecici();
  yaz(t, "  \n");
  const r = mcpKaydiEkle(t.dosya, "mssql-health", KAYIT);
  assert.ok(r.yedek);
  assert.deepEqual(JSON.parse(fs.readFileSync(t.dosya, "utf8")), { mcpServers: { "mssql-health": KAYIT } });
});

// --- reddedilmesi gerekenler: dosya BAYT BAYT ayni kalir ----------------------

const BOZUKLAR = [
  ["sonda fazladan virgul (issue'daki durum)", '{\n  "theme": "dark",\n  "mcpServers": {\n    "baska": {"command": "x"},\n  }\n}', "JSON_BOZUK"],
  ["yarim kalmis dosya", '{"theme": "dark", "mcpServers": {"baska": ', "JSON_BOZUK"],
  ["yorum satiri", '{\n // ayar\n "theme": "dark"\n}', "JSON_BOZUK"],
  ["JSON olmayan metin", "merhaba dunya", "JSON_BOZUK"],
  ["kok dizi", "[]", "KOK_NESNE_DEGIL"],
  ["kok null", "null", "KOK_NESNE_DEGIL"],
  ["kok metin", '"x"', "KOK_NESNE_DEGIL"],
  ["kok sayi", "42", "KOK_NESNE_DEGIL"],
  ["mcpServers dizi", '{"theme":"dark","mcpServers":[]}', "MCP_NESNE_DEGIL"],
  ["mcpServers metin", '{"mcpServers":"x"}', "MCP_NESNE_DEGIL"],
  ["mcpServers null", '{"mcpServers":null}', "MCP_NESNE_DEGIL"],
];

for (const [ad, icerik, kod] of BOZUKLAR) {
  test(`reddedilir ve dosya korunur: ${ad}`, () => {
    const t = gecici();
    yaz(t, icerik);
    const once = fs.readFileSync(t.dosya);
    const ogelerOnce = klasorOgeleri(t);
    assert.throws(
      () => mcpKaydiEkle(t.dosya, "mssql-health", KAYIT),
      (e) => e instanceof AyarHatasi && e.kod === kod && /dokunulmadı/.test(e.message)
    );
    assert.ok(fs.readFileSync(t.dosya).equals(once), "bayt bayt ayni olmali");
    assert.deepEqual(klasorOgeleri(t), ogelerOnce, "yan dosya (yedek/gecici) birakilmamali");
  });
}

test("okunamayan yol (dizin) reddedilir, hicbir sey olusmaz", () => {
  const t = gecici();
  fs.mkdirSync(t.dosya, { recursive: true }); // dosya yerine dizin
  assert.throws(() => mcpKaydiEkle(t.dosya, "mssql-health", KAYIT), (e) => e.kod === "OKUNAMADI");
  assert.ok(fs.statSync(t.dosya).isDirectory());
});

// --- yazma hatasinda ozgun dosya korunur --------------------------------------

function hataliFs(hangisi) {
  const sarmal = { ...fs };
  sarmal[hangisi] = () => { throw Object.assign(new Error("disk dolu (test)"), { code: "ENOSPC" }); };
  return sarmal;
}

for (const hangisi of ["writeSync", "fsyncSync", "renameSync"]) {
  test(`yazma hatasinda (${hangisi}) ozgun dosya korunur, gecici dosya silinir`, () => {
    const t = gecici();
    yaz(t, GECERLI);
    const once = fs.readFileSync(t.dosya);
    assert.throws(
      () => mcpKaydiEkle(t.dosya, "mssql-health", KAYIT, { fs: hataliFs(hangisi) }),
      (e) => e instanceof AyarHatasi && e.kod === "YAZILAMADI"
    );
    assert.ok(fs.readFileSync(t.dosya).equals(once));
    assert.equal(klasorOgeleri(t).filter((n) => n.includes("gecici")).length, 0);
  });
}

test("yedek alinamazsa kurulum durur ve dosya degismez", () => {
  const t = gecici();
  yaz(t, GECERLI);
  const once = fs.readFileSync(t.dosya);
  const f = { ...fs, writeFileSync: () => { throw new Error("yazma izni yok (test)"); } };
  assert.throws(() => mcpKaydiEkle(t.dosya, "mssql-health", KAYIT, { fs: f }), (e) => e.kod === "YAZILAMADI");
  assert.ok(fs.readFileSync(t.dosya).equals(once));
});
