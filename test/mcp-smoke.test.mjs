import { test } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { calistir, SENARYOLAR } from "../scripts/mcp-smoke.mjs";

const kok = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

test("MCP stdio: 18 arac ve baglantisiz tam_teshis davranisi", async () => {
  const r = await calistir({
    komut: process.execPath,
    args: [path.join(kok, "mcp", "index.js")],
    beklenenArac: 18,
  });
  assert.deepEqual(r.hatalar, []);
  assert.equal(r.sonuc.araclar, 18);
  assert.equal(Object.keys(r.sonuc.senaryolar).length, SENARYOLAR.length);
});

// Negatif dogrulama: duman testi gercekten hata yakaliyor mu
const sahte = path.join(kok, "test-fixtures", "sahte-mcp.mjs");
const sahteCalistir = (mod, beklenenArac = 18) => {
  process.env.SAHTE_MOD = mod;
  return calistir({ komut: process.execPath, args: [sahte], beklenenArac, zamanAsimiMs: 5000 })
    .finally(() => { delete process.env.SAHTE_MOD; });
};

test("duman testi: baglanti yokken 'Belirgin bir sorun bulunmadi' diyen sunucuyu yakalar", async () => {
  const r = await sahteCalistir("saglikli-gorunen");
  assert.equal(r.ok, false);
  assert.ok(r.hatalar.some((h) => h.includes("Belirgin bir sorun bulunmadi")));
  assert.ok(r.hatalar.some((h) => h.includes("0 kritik, 0 uyari")));
});

test("duman testi: arac sayisi tutmazsa hata verir", async () => {
  const r = await sahteCalistir("az-arac");
  assert.equal(r.ok, false);
  assert.ok(r.hatalar.some((h) => h.includes("17 arac geldi, 18 bekleniyordu")));
});

test("duman testi: tam_teshis cagrisinda cokan sunucuyu yakalar", async () => {
  const r = await sahteCalistir("cokme");
  assert.equal(r.ok, false);
  assert.ok(r.hatalar.length >= 4);
});
