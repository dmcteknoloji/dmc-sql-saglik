const $ = (id) => document.getElementById(id);

function readForm() {
  return {
    server: $("server").value.trim(),
    user: $("user").value.trim(),
    password: $("password").value,
    database: $("database").value.trim() || "master",
  };
}

function setStatus(kind, msg) {
  const s = $("status");
  s.className = "status " + kind;
  s.textContent = msg;
}

// Baglanti basarisi ile izin durumu ayri gosterilir (bkz. lib/yetki.js).
function yetkiMetni(y) {
  if (!y) return "";
  return y.uyari || ""; // metin lib/yetki.js'te uretilir, burada yalniz gosterilir
}

function validate(c) {
  if (!c.server) return "SQL sunucu adını girin.";
  if (!c.user) return "Kullanıcı adını girin.";
  if (!c.password) return "Şifreyi girin.";
  return null;
}

$("btnTest").addEventListener("click", async () => {
  const c = readForm();
  const err = validate(c);
  if (err) return setStatus("err", err);
  setStatus("info", "Bağlanılıyor...");
  $("btnTest").disabled = true;
  const r = await window.api.testConnection(c);
  $("btnTest").disabled = false;
  if (!r.ok) return setStatus("err", "✗ Bağlanılamadı: " + r.error);
  const yt = yetkiMetni(r.yetki);
  if (yt) setStatus("warn", "✓ Bağlantı başarılı — " + r.info + "\n⚠ " + yt);
  else setStatus("ok", "✓ Bağlantı başarılı — " + r.info + (r.yetki && r.yetki.tamam ? "\n✓ Gerekli izinler tamam." : ""));
});

let lastConfigPath = "";

$("btnInstall").addEventListener("click", async () => {
  const c = readForm();
  const err = validate(c);
  if (err) return setStatus("err", err);
  setStatus("info", "Önce bağlantı doğrulanıyor...");
  $("btnInstall").disabled = true;
  const t = await window.api.testConnection(c);
  if (!t.ok) {
    $("btnInstall").disabled = false;
    return setStatus("err", "✗ Kurulmadı — bağlantı başarısız: " + t.error);
  }
  setStatus("info", "Kuruluyor...");
  const r = await window.api.install(c);
  $("btnInstall").disabled = false;
  if (r.ok) {
    lastConfigPath = r.path;
    const w = yetkiMetni(t.yetki);
    $("doneWarn").textContent = w ? "⚠ " + w : "";
    $("doneWarn").style.display = w ? "block" : "none";
    $("form").style.display = "none";
    $("done").style.display = "block";
  } else {
    setStatus("err", "✗ Kurulum hatası: " + r.error);
  }
});

$("btnConfig")?.addEventListener("click", () => {
  if (lastConfigPath) window.api.openPath(lastConfigPath);
});
$("btnClose")?.addEventListener("click", () => window.close());
$("btnSentinel")?.addEventListener("click", () => window.api.openUrl("https://sentineldb360.com"));
$("btnCopy")?.addEventListener("click", async (e) => {
  e.preventDefault();
  const r = await window.api.copyConfig(readForm());
  $("btnCopy").textContent = r.ok ? "Kopyalandı ✓ (istemcinin MCP ayarına yapıştır)" : "Kopyalanamadı";
});


// --- Hizli Tarama ---------------------------------------------------------
function renderScan(r) {
  const k = window.Kartlar.kartlariUret(r);
  $("scanHead").innerHTML = k.baslik;
  $("scanUyari").innerHTML = k.uyari ? window.Kartlar.esc(k.uyari) : "";
  $("scanUyari").style.display = k.uyari ? "block" : "none";
  const E = window.Kartlar.esc;
  $("scanCards").innerHTML = k.kartlar.map((c) =>
    `<div class="card ${E(c.durum)}" title="${E(c.detay)}"><span class="ico">${E(c.ico)}</span><span class="lbl">${E(c.lbl)}</span><span class="val">${E(c.val)}</span></div>`
  ).join("") || `<div class="card">Veri alınamadı.</div>`;
}

async function runScan() {
  const c = readForm();
  const err = validate(c);
  if (err) return setStatus("err", err);
  setStatus("info", "Taranıyor...");
  $("btnScan").disabled = true;
  const r = await window.api.quickScan(c);
  $("btnScan").disabled = false;
  if (!r.ok) return setStatus("err", "✗ Taranamadı: " + r.error);
  $("status").className = "status";
  renderScan(r);
  $("form").style.display = "none";
  $("scan").style.display = "block";
}

$("btnScan")?.addEventListener("click", runScan);
$("btnScanBack")?.addEventListener("click", () => { $("scan").style.display = "none"; $("form").style.display = "block"; });
$("btnScanSentinel")?.addEventListener("click", () => window.api.openUrl("https://sentineldb360.com"));
