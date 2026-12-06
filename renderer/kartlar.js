// Hizli Tarama sonucunu kartlara cevirir (saf fonksiyon: DOM'a dokunmaz, test edilebilir).
// Tarayicida window.Kartlar, Node'da module.exports olarak yuklenir.
(function (kok) {
  function esc(v) {
    return String(v == null ? "" : v)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }

  var NEDEN = {
    izin: "izin yok",
    zaman_asimi: "zaman aşımı",
    baglanti: "bağlantı koptu",
    hata: "sorgu hatası",
  };

  var BOLUM_ADI = {
    health: "Sunucu bilgisi",
    blocking: "Blocking",
    missing: "Eksik index önerisi",
    wait: "En çok bekleme",
    backup: "Yedek durumu",
    disk: "Disk boş alan",
    tempdb: "tempdb boyutu",
  };

  function okunamadiMetni(b, bolum) {
    if (bolum === "backup" && b.neden === "zaman_asimi") return "Okunamadı: sorgu zaman aşımına uğradı (msdb büyük olabilir)";
    if (bolum === "backup" && b.neden === "izin") return "Okunamadı: msdb okuma izni yok";
    return "Okunamadı: " + (NEDEN[b.neden] || NEDEN.hata);
  }

  function kart(durum, ico, lbl, val, detay) {
    return { durum: durum, ico: ico, lbl: lbl, val: val, detay: detay || "" };
  }

  function yedekKartlari(v) {
    if (!v || !v.kapsam) return [kart("", "—", BOLUM_ADI.backup, "Kullanıcı veritabanı yok")];
    if (!v.bulgular.length) {
      var en = v.enEski ? "en eski: " + v.enEski.db + ", " + v.enEski.saat + " saat önce" : "";
      return [kart("", "✓", "Full yedekler güncel (" + v.kapsam + " DB)", en ? en : "—")];
    }
    return v.bulgular.map(function (b) {
      var d = b.dbler.join(", ");
      var lbl;
      switch (b.tur) {
        case "gecmis_bos": lbl = "msdb yedek geçmişi boş, yedek durumu doğrulanamadı"; break;
        case "kayitsiz": lbl = "Full yedek kaydı yok (son " + b.gun + " günlük msdb geçmişi)"; break;
        case "diff_log": lbl = "Full yedek kaydı yok, yalnız diff/log kaydı var"; break;
        case "kisa_gecmis": lbl = "msdb geçmişi kısa (" + b.gun + " gün), yedek durumu doğrulanamadı"; break;
        case "ag_kayitsiz": lbl = "Bu replikada full kaydı yok (AG: yedek başka replikada olabilir)"; break;
        case "eski": lbl = "Son full yedek 24 saatten eski"; break;
        case "ag_eski": lbl = "Bu replikadaki son full kaydı 24 saatten eski (AG)"; break;
        default: lbl = "Yedek bulgusu";
      }
      var val = (b.eskiler && b.eskiler.length ? b.eskiler.map(function (x) { return x.db + " " + x.saat + " sa"; }).join(", ") : d);
      return kart(b.s === 0 ? "bad" : "warn", b.s === 0 ? "⛔" : "⚠", lbl, val);
    });
  }

  // r: main sureci quick-scan sonucu { ok, eksik, okunamayan, bolumler }
  function kartlariUret(r) {
    var B = r.bolumler || {};
    var kartlar = [];
    var h = B.health && B.health.durum === "olculdu" ? B.health.veri : null;

    var baslik;
    if (h) {
      var gun = h.uptime_saat != null ? Math.floor(h.uptime_saat / 24) : null;
      baslik = "<b>" + esc(h.makine) + "</b> · " + esc(h.edition || "") + " " + esc(h.surum || "") + "<br/>" +
        (gun != null ? gun + " gün uptime" : "") + " · " + esc(h.db == null ? "?" : h.db) + " veritabanı";
    } else if (B.health && B.health.durum === "okunamadi") {
      baslik = "Sunucu bilgisi okunamadı (" + esc(NEDEN[B.health.neden] || NEDEN.hata) + ")";
    } else {
      baslik = "Sunucu bilgisi alınamadı";
    }
    if (h && h.offline > 0) kartlar.push(kart("bad", "⛔", "Online olmayan DB", h.offline));

    function okunamadiKarti(ad) {
      var b = B[ad];
      if (!b || b.durum !== "okunamadi") return false;
      if (ad !== "health") kartlar.push(kart("unk", "?", BOLUM_ADI[ad], okunamadiMetni(b, ad), b.mesaj));
      return true;
    }
    function veriYokKarti(ad) {
      var b = B[ad];
      if (b && b.durum === "veri_yok") { kartlar.push(kart("", "—", BOLUM_ADI[ad], "Veri yok")); return true; }
      return false;
    }

    if (!okunamadiKarti("blocking") && !veriYokKarti("blocking") && B.blocking) {
      var n = B.blocking.veri.n;
      if (n != null) kartlar.push(kart(n > 0 ? "warn" : "", n > 0 ? "⚠" : "✓", "Blocking (engellenen oturum)", n));
    }
    if (!okunamadiKarti("wait") && !veriYokKarti("wait") && B.wait) {
      var w = B.wait.veri;
      if (w && w.tur) kartlar.push(kart(w.yuzde >= 40 ? "warn" : "", "◔", "En çok bekleme", w.tur + " · %" + w.yuzde));
    }
    if (!okunamadiKarti("missing") && !veriYokKarti("missing") && B.missing) {
      var m = B.missing.veri.n;
      if (m != null) kartlar.push(kart(m > 0 ? "warn" : "", m > 0 ? "⚠" : "✓", "Eksik index önerisi", m));
    }
    if (!okunamadiKarti("backup") && B.backup) Array.prototype.push.apply(kartlar, yedekKartlari(B.backup.veri));
    if (!okunamadiKarti("disk") && !veriYokKarti("disk") && B.disk) {
      var d = B.disk.veri;
      if (d && d.bos_yuzde != null) {
        var st = d.bos_yuzde < 15 ? "bad" : (d.bos_yuzde < 25 ? "warn" : "");
        var ic = d.bos_yuzde < 15 ? "⛔" : (d.bos_yuzde < 25 ? "⚠" : "✓");
        kartlar.push(kart(st, ic, "Disk boş alan (" + (d.disk || "") + ")", "%" + d.bos_yuzde));
      }
    }
    if (!okunamadiKarti("tempdb") && !veriYokKarti("tempdb") && B.tempdb) {
      var t = B.tempdb.veri;
      if (t && t.toplam_mb != null) kartlar.push(kart("", "💾", "tempdb toplam boyut", t.toplam_mb + " MB"));
    }
    okunamadiKarti("health");

    var toplam = Object.keys(B).length;
    var bozuk = (r.okunamayan || []).length;
    var uyari = null;
    if (toplam && bozuk === toplam) {
      uyari = "Hiçbir bölüm okunamadı (" + toplam + "/" + toplam + "). Bu bir “sorun yok” sonucu değildir: izinleri kontrol edin.";
    } else if (bozuk > 0) {
      uyari = "Tarama eksik: " + toplam + " bölümden " + bozuk + " tanesi okunamadı. Okunamayan alanlar için bir şey söylenemez.";
    }
    return { baslik: baslik, kartlar: kartlar, uyari: uyari, eksik: bozuk > 0 };
  }

  var cikti = { esc: esc, kartlariUret: kartlariUret };
  if (typeof module !== "undefined" && module.exports) module.exports = cikti;
  else kok.Kartlar = cikti;
})(typeof window !== "undefined" ? window : this);
