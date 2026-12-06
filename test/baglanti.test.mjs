// Sihirbaz ve MCP ayni baglanti sozlesmesini kullanmali (issue #3)
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const b = require("../mcp/lib/baglanti.cjs");

// Sihirbazin ve MCP'nin kullandigi iki yolu birebir taklit eder
function sihirbazAyari(form) {
  return b.mssqlAyarlari(b.normalle(form), { connectionTimeout: 10000, requestTimeout: 10000 });
}
function mcpAyari(env) {
  return b.mssqlAyarlari(b.envdenOku(env), { connectionTimeout: 10000, requestTimeout: 10000 });
}
function kurulanMcpAyari(form) {
  // kurulum IPC'sinin yazdigi env -> MCP'nin okudugu ayar
  return mcpAyari(b.envGirdisi(b.normalle(form)));
}

const PAROLALAR = [
  "Abc123!x ",            // sonu bosluk (issue'daki ornek)
  " basta bosluk",
  "iki  ic  bosluk",
  "a;b=c",                // ; ve =
  'tirnak"lı\'tek',
  "Pa$$;word=1;Encrypt=false", // baglanti dizesine enjeksiyon denemesi
  "ŞİFRE-ğüş",
  "x".repeat(200),
];

for (const parola of PAROLALAR) {
  test(`parola kayipsiz gecer: ${JSON.stringify(parola.slice(0, 24))}`, () => {
    const form = { server: "sql01,1433", user: "mcp_readonly", password: parola, database: "master" };  // parola-kapisi: sahte
    const s = sihirbazAyari(form);
    const m = kurulanMcpAyari(form);
    assert.equal(s.password, parola);
    assert.equal(m.password, parola);
    assert.deepEqual(m, s);
  });
}

test("ana bilgisayar ve port iki tarafta ayni yorumlanir", () => {
  const girdiler = [
    ["SQL01", "SQL01", undefined],
    ["SQL01,1433", "SQL01", 1433],
    ["SQL01, 1500", "SQL01", 1500],
    ["tcp:SQL01,14330", "SQL01", 14330],
    ["TCP:10.0.0.5,1433", "10.0.0.5", 1433],
    ["SQL01\\ORNEK", "SQL01\\ORNEK", undefined],
    ["  SQL01  ", "SQL01", undefined],
    ["SQL01,", "SQL01", undefined],
  ];
  for (const [ham, sunucu, port] of girdiler) {
    const form = { server: ham, user: "u", password: "p" };  // parola-kapisi: sahte
    const s = sihirbazAyari(form);
    const m = kurulanMcpAyari(form);
    assert.equal(s.server, sunucu, ham);
    assert.equal(s.port, port, ham);
    assert.deepEqual(m, s, ham);
  }
});

test("gecersiz port anlasilir hata verir", () => {
  assert.throws(() => b.normalle({ server: "SQL01,abc" }), /Port/);
  assert.throws(() => b.normalle({ server: "SQL01,99999" }), /Port/);
  assert.throws(() => b.normalle({ server: "SQL01,0" }), /Port/);
});

test("ReadOnly yonlendirmesi iki akista da ayni ve varsayilan acik", () => {
  const form = { server: "sql01", user: "u", password: "p" };  // parola-kapisi: sahte
  assert.equal(sihirbazAyari(form).options.readOnlyIntent, true);
  assert.equal(kurulanMcpAyari(form).options.readOnlyIntent, true);
  // acikca kapatilirsa iki tarafta da kapali
  const kapali = { ...form, readOnlyIntent: false };
  assert.equal(sihirbazAyari(kapali).options.readOnlyIntent, false);
  assert.equal(kurulanMcpAyari(kapali).options.readOnlyIntent, false);
});

test("encrypt ve trustServerCertificate varsayilanlari iki akista ayni", () => {
  const form = { server: "sql01", user: "u", password: "p" };  // parola-kapisi: sahte
  for (const c of [sihirbazAyari(form), kurulanMcpAyari(form)]) {
    assert.equal(c.options.encrypt, true);
    assert.equal(c.options.trustServerCertificate, true);
    assert.equal(c.database, "master");
  }
});

test("bos veritabani master olur", () => {
  assert.equal(sihirbazAyari({ server: "s", user: "u", password: "p", database: "  " }).database, "master");  // parola-kapisi: sahte
});

test("sunucu yoksa MCP anlasilir hata verir", () => {
  assert.throws(() => b.mssqlAyarlari(b.envdenOku({})), /Baglanti yok/);
});

// --- eski kurulumlar: v1.0.8'in yazdigi baglanti dizesi ---------------------

test("v1.0.8 baglanti dizesi eskisiyle ayni ayari verir (geriye uyumluluk)", () => {
  const cs =
    "Server=SQL01,1433;Database=master;User Id=mcp_readonly;Password=Abc123x;" +  // parola-kapisi: sahte
    "Encrypt=true;TrustServerCertificate=true;ApplicationIntent=ReadOnly;";
  const c = mcpAyari({ MSSQL_CONNECTION_STRING: cs });
  assert.deepEqual(c, {
    server: "SQL01",
    port: 1433,
    database: "master",
    user: "mcp_readonly",
    password: "Abc123x",  // parola-kapisi: sahte
    options: { encrypt: true, trustServerCertificate: true, readOnlyIntent: true },
    connectionTimeout: 10000,
    requestTimeout: 10000,
  });
});

test("eski dizede anahtar takma adlari ve bosluklar", () => {
  const cs = "Data Source=tcp:SQL01,1500 ; Initial Catalog = HEPIYI ; uid = u1 ; pwd = pw1 ; Encrypt = false ; Trust Server Certificate = no";  // parola-kapisi: sahte
  const c = mcpAyari({ MSSQL_CONNECTION_STRING: cs });
  assert.equal(c.server, "SQL01");
  assert.equal(c.port, 1500);
  assert.equal(c.database, "HEPIYI");
  assert.equal(c.user, "u1");
  assert.equal(c.password, "pw1");  // parola-kapisi: sahte
  assert.equal(c.options.encrypt, false);
  assert.equal(c.options.trustServerCertificate, false);
  assert.equal(c.options.readOnlyIntent, true);
});

test("eski dizede ApplicationIntent=ReadWrite korunur", () => {
  const c = mcpAyari({ MSSQL_CONNECTION_STRING: "Server=s;User Id=u;Password=p;ApplicationIntent=ReadWrite" });  // parola-kapisi: sahte
  assert.equal(c.options.readOnlyIntent, false);
});

test("baglanti dizesinde tirnakli deger: ; = bosluk korunur", () => {
  const dizeler = [
    ['Server=s;User Id=u;Password="a;b=c ";Database=d', "a;b=c "],  // parola-kapisi: sahte
    ["Server=s;User Id=u;Password='x;y';Database=d", "x;y"],  // parola-kapisi: sahte
    ['Server=s;User Id=u;Password="iki""tirnak";Database=d', 'iki"tirnak'],  // parola-kapisi: sahte
  ];
  for (const [cs, beklenen] of dizeler) {
    const c = mcpAyari({ MSSQL_CONNECTION_STRING: cs });
    assert.equal(c.password, beklenen, cs);
    assert.equal(c.database, "d", cs);
  }
});

test("kapanmamis tirnak sabit metin sayilir (eski kayitlari bozmaz)", () => {
  const c = mcpAyari({ MSSQL_CONNECTION_STRING: 'Server=s;User Id=u;Password="abc;Database=d' });  // parola-kapisi: sahte
  assert.equal(c.password, '"abc');  // parola-kapisi: sahte
  assert.equal(c.database, "d");
});

test("MSSQL_CONNECTION_STRING varsa yapilandirilmis alanlara onceliklidir (eski davranis)", () => {
  const c = mcpAyari({ MSSQL_CONNECTION_STRING: "Server=a;User Id=u;Password=p", MSSQL_SERVER: "b" });  // parola-kapisi: sahte
  assert.equal(c.server, "a");
});

test("yapilandirilmis alanlar (MSSQL_SERVER/PORT/USER/PASSWORD) okunur", () => {
  const c = mcpAyari({ MSSQL_SERVER: "h", MSSQL_PORT: "1444", MSSQL_USER: "u", MSSQL_PASSWORD: "p w ", MSSQL_DATABASE: "d" });  // parola-kapisi: sahte
  assert.equal(c.server, "h");
  assert.equal(c.port, 1444);
  assert.equal(c.password, "p w ");  // parola-kapisi: sahte
  assert.equal(c.database, "d");
});

test("envGirdisi baglanti dizesi uretmez", () => {
  const env = b.envGirdisi(b.normalle({ server: "h,1433", user: "u", password: "p;q" }));  // parola-kapisi: sahte
  assert.equal(env.MSSQL_CONNECTION_STRING, undefined);
  assert.equal(env.MSSQL_PORT, "1433");
  assert.equal(env.MSSQL_PASSWORD, "p;q");  // parola-kapisi: sahte
});
