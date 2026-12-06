// Gercek MCP sureci (stdio) uzerinden: SQL Server olmadan calisan regresyon testleri
import test from "node:test";
import assert from "node:assert/strict";
import { mcpCalistir } from "../test-destek/mcp-istemci.mjs";

const KAPALI_PORT = { MSSQL_SERVER: "127.0.0.1", MSSQL_PORT: "1", MSSQL_USER: "u", MSSQL_PASSWORD: "x" };  // parola-kapisi: sahte

test("18 arac listelenir", async () => {
  const araclar = await mcpCalistir({}, (m) => m.araclar());
  assert.equal(araclar.length, 18);
  assert.ok(araclar.some((a) => a.name === "tam_teshis"));
});

test("sunucuya ulasilamazsa tam_teshis HATA doner, sorun yok demez", async () => {
  const r = await mcpCalistir(KAPALI_PORT, (m) => m.cagir("tam_teshis"));
  assert.equal(r.isError, true);
  const t = r.content[0].text;
  assert.match(t, /URETILEMEDI/);
  assert.match(t, /DEGILDIR/);
  assert.doesNotMatch(t, /Belirgin bir sorun bulunmadi/);
  assert.doesNotMatch(t, /0 kritik, 0 uyari/);
});

test("baglanti bilgisi hic yoksa tam_teshis anlasilir hata doner, surec cokmez", async () => {
  const r = await mcpCalistir({}, async (m) => {
    const ilk = await m.cagir("tam_teshis");
    const ikinci = await m.cagir("sunucu_sagligi"); // surec hala yasiyor
    return { ilk, ikinci };
  });
  assert.equal(r.ilk.isError, true);
  assert.match(r.ilk.content[0].text, /Baglanti yok/);
  assert.doesNotMatch(r.ilk.content[0].text, /Belirgin bir sorun bulunmadi/);
  assert.equal(r.ikinci.isError, true);
});

test("tek tek arac de ulasilamayan sunucuda hata doner (karne ile tutarli)", async () => {
  const r = await mcpCalistir(KAPALI_PORT, (m) => m.cagir("sunucu_sagligi"));
  assert.equal(r.isError, true);
});
