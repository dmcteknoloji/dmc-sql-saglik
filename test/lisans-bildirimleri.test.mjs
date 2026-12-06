import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { topla, kontrolEt, metinUret } from "../scripts/ucuncu-taraf-bildirimleri.mjs";

const kok = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
// Windows checkout CRLF getirebilir: satir sonlari normallestirilir
const oku = (...p) => fs.readFileSync(path.join(kok, ...p), "utf8").replace(/\r\n/g, "\n");
const pj = JSON.parse(oku("package.json"));
const mcpPj = JSON.parse(oku("mcp", "package.json"));
const bagimlilikVar = fs.existsSync(path.join(kok, "node_modules", "mssql")) && fs.existsSync(path.join(kok, "mcp", "node_modules", "mssql"));

test("LICENSE kokte, MIT ve manifestlerle uyumlu", () => {
  const l = oku("LICENSE");
  assert.match(l, /^MIT License\n/);
  assert.match(l, /Copyright \(c\) 2026 .+/);
  assert.equal(pj.license, "MIT");
  assert.equal(mcpPj.license, "MIT");
});

test("LICENSE ve THIRD-PARTY-NOTICES.txt kurucuya girecek sekilde tanimli", () => {
  assert.deepEqual(pj.build.extraFiles, ["LICENSE", "THIRD-PARTY-NOTICES.txt"]);
  assert.ok(fs.existsSync(path.join(kok, "THIRD-PARTY-NOTICES.txt")));
});

test("kontrolEt: bildirimde olmayan paketi ve izinsiz lisansi yakalar", () => {
  const liste = [
    { ad: "a", surum: "1.0.0", lisans: "MIT" },
    { ad: "b", surum: "2.0.0", lisans: "GPL-3.0-only" },
  ];
  const metin = "\na@1.0.0\n";
  const s = kontrolEt(liste, metin);
  assert.equal(s.length, 2);
  assert.ok(s.some((x) => x.includes("bildirimde yok: b@2.0.0")));
  assert.ok(s.some((x) => x.includes("izinli listede olmayan lisans: b@2.0.0")));
  assert.deepEqual(kontrolEt([{ ad: "c", surum: "1.0.0", lisans: "(MIT OR Apache-2.0)" }], "\nc@1.0.0\n"), []);
});

test("THIRD-PARTY-NOTICES.txt tum uretim bagimliliklarini kapsiyor ve lisanslar izinli", { skip: !bagimlilikVar && "npm ci yapilmamis" }, () => {
  const { liste, eksik } = topla();
  assert.deepEqual(eksik, []);
  assert.ok(liste.length > 100);
  assert.ok(liste.some((p) => p.ad === "mssql") && liste.some((p) => p.ad === "@modelcontextprotocol/sdk"));
  assert.deepEqual(kontrolEt(liste, oku("THIRD-PARTY-NOTICES.txt")), []);
  assert.ok(!liste.some((p) => p.ad === "electron" || p.ad === "electron-builder"), "dev bagimliliklari girmemeli");
});

test("metinUret: lisans metnini ve surumu yazar", () => {
  const t = metinUret([{ ad: "x", surum: "1.2.3", lisans: "MIT", depo: "git+https://example.com/x.git", metinler: [{ dosya: "LICENSE", metin: "METIN" }] }]);
  assert.match(t, /\nx@1\.2\.3\nLisans: MIT\nKaynak: https:\/\/example\.com\/x\.git\n/);
  assert.match(t, /\[LICENSE\]\nMETIN/);
});
