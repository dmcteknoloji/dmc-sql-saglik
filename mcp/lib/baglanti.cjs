"use strict";
// Ortak SQL baglanti sozlesmesi.
// Kurulum sihirbazi (main.js: baglanti testi, hizli tarama, kurulum, panoya kopyalama)
// ve gomulu MCP sunucusu (mcp/index.js) AYNI kodu kullanir. Boylece sihirbazda
// test edilen ayar ile MCP'nin gercekte kullandigi ayar birbirinden ayrilmaz.
//
// Sozlesme (normal biçim): { server, port, database, user, password,
//   encrypt, trustServerCertificate, readOnlyIntent }
//  - password HICBIR yerde kirpilmaz, ayristirilmaz, degistirilmez.
//  - server: ana bilgisayar (HOST ya da HOST\ORNEK). Port ayri alandir.
//  - Varsayilanlar: encrypt=true, trustServerCertificate=true, readOnlyIntent=true.

const VARSAYILAN = Object.freeze({
  database: "master",
  encrypt: true,
  trustServerCertificate: true,
  readOnlyIntent: true,
});

function portCoz(ham) {
  const s = String(ham).trim();
  if (!/^\d+$/.test(s)) throw new Error("Port bir sayi olmali: " + s);
  const n = Number(s);
  if (n < 1 || n > 65535) throw new Error("Port 1-65535 araliginda olmali: " + s);
  return n;
}

// "tcp:HOST,1433" / "HOST,1433" / "HOST\\ORNEK" / "HOST" -> { server, port }
function sunucuAyir(ham) {
  let s = String(ham == null ? "" : ham).trim().replace(/^tcp:/i, "");
  const i = s.lastIndexOf(",");
  if (i < 0) return { server: s, port: undefined };
  const sunucu = s.slice(0, i).trim();
  const portMetni = s.slice(i + 1);
  if (portMetni.trim() === "") return { server: sunucu, port: undefined };
  return { server: sunucu, port: portCoz(portMetni) };
}

function mantiksal(v, varsayilan) {
  if (v === undefined || v === null || v === "") return varsayilan;
  if (typeof v === "boolean") return v;
  return /^(true|yes|1|evet)$/i.test(String(v).trim());
}

// Sihirbaz form nesnesi ({server,user,password,database}) -> sozlesme
function normalle(c) {
  c = c || {};
  const { server, port } = sunucuAyir(c.server);
  const kesin = c.port !== undefined && c.port !== null && String(c.port).trim() !== "" ? portCoz(c.port) : port;
  return {
    server,
    port: kesin,
    database: String(c.database == null ? "" : c.database).trim() || VARSAYILAN.database,
    user: c.user == null ? undefined : String(c.user).trim(),
    password: c.password == null ? undefined : String(c.password), // KIRPMA YOK
    encrypt: mantiksal(c.encrypt, VARSAYILAN.encrypt),
    trustServerCertificate: mantiksal(c.trustServerCertificate, VARSAYILAN.trustServerCertificate),
    readOnlyIntent: mantiksal(c.readOnlyIntent, VARSAYILAN.readOnlyIntent),
  };
}

// Sozlesme -> mssql paketinin yapilandirmasi
function mssqlAyarlari(n, ekstra) {
  if (!n || !n.server) {
    throw new Error(
      "Baglanti yok: MSSQL_SERVER (ve MSSQL_USER/MSSQL_PASSWORD) ya da MSSQL_CONNECTION_STRING ortam degiskenlerini ver."
    );
  }
  const cfg = {
    server: n.server,
    port: n.port,
    database: n.database || VARSAYILAN.database,
    user: n.user,
    password: n.password,
    options: {
      encrypt: n.encrypt === undefined ? VARSAYILAN.encrypt : n.encrypt,
      trustServerCertificate:
        n.trustServerCertificate === undefined ? VARSAYILAN.trustServerCertificate : n.trustServerCertificate,
      readOnlyIntent: n.readOnlyIntent === undefined ? VARSAYILAN.readOnlyIntent : n.readOnlyIntent,
    },
  };
  return Object.assign(cfg, ekstra || {});
}

// Yeni kayitlar yapilandirilmis alanlarla yazilir (baglanti dizesi YOK):
// parolada ; = " ' bosluk gibi karakterler dizgi ayristirmasina girmez.
function envGirdisi(n) {
  const env = {
    MSSQL_SERVER: n.server,
    MSSQL_DATABASE: n.database || VARSAYILAN.database,
    MSSQL_USER: n.user,
    MSSQL_PASSWORD: n.password,
    MSSQL_ENCRYPT: String(n.encrypt !== false),
    MSSQL_TRUST_SERVER_CERTIFICATE: String(n.trustServerCertificate !== false),
    MSSQL_READ_ONLY_INTENT: String(n.readOnlyIntent !== false),
  };
  if (n.port !== undefined) env.MSSQL_PORT = String(n.port);
  return env;
}

// --- eski bicim: ADO baglanti dizesi (geriye uyumluluk) ----------------------
// "anahtar=deger;..." Degerler "..." ya da '...' ile sarilabilir (icteki tirnak ikilenir).
// Sarilmamis degerlerin bas/son boslugu atilir; sarilmis degerlerin ATILMAZ.
function adoParcala(cs) {
  const cift = [];
  let i = 0;
  const n = cs.length;
  while (i < n) {
    const es = cs.indexOf("=", i);
    const nok0 = cs.indexOf(";", i);
    if (es < 0 || (nok0 >= 0 && nok0 < es)) {
      if (nok0 < 0) break;
      i = nok0 + 1;
      continue;
    }
    const anahtar = cs.slice(i, es).trim().toLowerCase();
    i = es + 1;
    while (i < n && (cs[i] === " " || cs[i] === "\t")) i++;
    let deger;
    const q = cs[i];
    let kapandi = false;
    if (q === '"' || q === "'") {
      let j = i + 1;
      let tampon = "";
      for (; j < n; j++) {
        if (cs[j] === q) {
          if (cs[j + 1] === q) { tampon += q; j++; continue; }
          kapandi = true;
          break;
        }
        tampon += cs[j];
      }
      if (kapandi) {
        deger = tampon;
        i = j + 1;
        const nok = cs.indexOf(";", i);
        i = nok < 0 ? n : nok + 1;
      }
    }
    if (!kapandi) {
      const nok = cs.indexOf(";", i);
      const bitis = nok < 0 ? n : nok;
      deger = cs.slice(i, bitis).trim();
      i = bitis + 1;
    }
    cift.push([anahtar, deger]);
  }
  return cift;
}

function adoAyristir(cs) {
  const n = {};
  for (const [k, v] of adoParcala(String(cs))) {
    if (["server", "data source", "addr", "address", "network address"].includes(k)) {
      const s = sunucuAyir(v);
      n.server = s.server;
      n.port = s.port;
    } else if (["database", "initial catalog"].includes(k)) n.database = v;
    else if (["user id", "uid", "user"].includes(k)) n.user = v;
    else if (["password", "pwd"].includes(k)) n.password = v;
    else if (k === "encrypt") n.encrypt = /^(true|yes|1)$/i.test(v);
    else if (["trustservercertificate", "trust server certificate"].includes(k))
      n.trustServerCertificate = /^(true|yes|1)$/i.test(v);
    else if (["applicationintent", "application intent"].includes(k))
      n.readOnlyIntent = /^readonly$/i.test(v);
  }
  return n;
}

// Ortam degiskenlerinden sozlesme. MSSQL_CONNECTION_STRING varsa (eski kurulumlar) o okunur.
function envdenOku(env) {
  env = env || process.env;
  if (env.MSSQL_CONNECTION_STRING) return normalle(adoAyristir(env.MSSQL_CONNECTION_STRING));
  return normalle({
    server: env.MSSQL_SERVER,
    port: env.MSSQL_PORT,
    database: env.MSSQL_DATABASE,
    user: env.MSSQL_USER,
    password: env.MSSQL_PASSWORD,
    encrypt: env.MSSQL_ENCRYPT,
    trustServerCertificate: env.MSSQL_TRUST_SERVER_CERTIFICATE,
    readOnlyIntent: env.MSSQL_READ_ONLY_INTENT,
  });
}

module.exports = {
  VARSAYILAN,
  sunucuAyir,
  normalle,
  mssqlAyarlari,
  envGirdisi,
  adoAyristir,
  envdenOku,
};
