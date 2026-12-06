import { test } from "node:test";
import assert from "node:assert/strict";
import { izinHatasiMi, hataMetni } from "../mcp/lib/hata.js";

const izinHatasi = Object.assign(new Error("The user does not have permission to perform this action."), { number: 297 });
const msdbHatasi = Object.assign(
  new Error('The server principal "x" is not able to access the database "msdb" under the current security context.'),
  { number: 916 }
);
const baglantiHatasi = Object.assign(new Error("Failed to connect to 10.0.0.1:1433 - connect ECONNREFUSED"), { code: "ESOCKET" });
const surum = (s) => async () => [{ s }];

test("izin hatasi numara ve metinle taninir, baglanti hatasi taninmaz", () => {
  assert.equal(izinHatasiMi(izinHatasi), true);
  assert.equal(izinHatasiMi(msdbHatasi), true);
  assert.equal(izinHatasiMi(new Error("VIEW SERVER STATE permission was denied on object 'server'")), true);
  assert.equal(izinHatasiMi(baglantiHatasi), false);
});

test("SQL 2022'de VIEW SERVER PERFORMANCE STATE onerilir", async () => {
  const m = await hataMetni("sunucu_sagligi", izinHatasi, surum(16));
  assert.match(m, /IZIN hatasi/);
  assert.match(m, /VIEW SERVER PERFORMANCE STATE/);
  assert.match(m, /SQL Server 2022/);
});

test("SQL 2017'de VIEW SERVER STATE onerilir, 2022 izni onerilmez", async () => {
  const m = await hataMetni("sunucu_sagligi", izinHatasi, surum(14));
  assert.match(m, /VIEW SERVER STATE/);
  assert.doesNotMatch(m, /PERFORMANCE/);
});

test("yedek_durumu icin msdb erisimi istenir, sunucu izni degil", async () => {
  const m = await hataMetni("yedek_durumu", msdbHatasi, surum(16));
  assert.match(m, /msdb/);
  assert.match(m, /backupset/);
  assert.doesNotMatch(m, /VIEW SERVER/);
});

test("baglanti hatasinda izin adi onerilmez", async () => {
  const m = await hataMetni("sunucu_sagligi", baglantiHatasi, async () => { throw new Error("yok"); });
  assert.doesNotMatch(m, /VIEW SERVER/);
  assert.match(m, /izin hatasi gibi gorunmuyor/);
});

test("surum okunamazsa her iki izin adi acikca anlatilir", async () => {
  const m = await hataMetni("sunucu_sagligi", izinHatasi, async () => { throw new Error("yok"); });
  assert.match(m, /2022 ve sonrasinda VIEW SERVER PERFORMANCE STATE/);
  assert.match(m, /2019 ve oncesinde VIEW SERVER STATE/);
});
