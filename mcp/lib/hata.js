// MCP arac hatalarini kullaniciya anlasilir metne cevirir.
// Izin hatasi ile baglanti/diger hatalar ayri ele alinir; izin adi sunucu surumune gore secilir.

const IZIN_NUMARALARI = new Set([229, 230, 262, 297, 300, 371, 916]);

export function izinHatasiMi(e) {
  const no = e && (e.number ?? e.originalError?.info?.number);
  if (IZIN_NUMARALARI.has(no)) return true;
  return /permission (was )?denied|does not have permission|not able to access the database/i.test(
    String((e && e.message) || "")
  );
}

export function msdbHatasiMi(arac, e) {
  return arac === "yedek_durumu" || /\bmsdb\b/i.test(String((e && e.message) || ""));
}

const SURUM_ADLARI = { 12: "2014", 13: "2016", 14: "2017", 15: "2019", 16: "2022", 17: "2025" };

export function surumAdi(anaSurum) {
  return SURUM_ADLARI[Number(anaSurum)] || `ana surum ${anaSurum}`;
}

export function izinAdi(anaSurum) {
  return Number(anaSurum) >= 16 ? "VIEW SERVER PERFORMANCE STATE" : "VIEW SERVER STATE";
}

// calistir: (sorgu) => satirlar. Surum alinamazsa (baglanti yok vb.) genel metin verilir.
export async function hataMetni(arac, e, calistir) {
  const ilk = `'${arac}' calistirilamadi: ${e.message}`;
  if (!izinHatasiMi(e)) {
    return (
      ilk +
      "\n\nKontrol: baglanti bilgileri dogru mu? Sunucu erisilebilir mi? " +
      "Bu bir izin hatasi gibi gorunmuyor."
    );
  }
  let surum = null;
  try {
    const r = await calistir(
      "SELECT CONVERT(int, PARSENAME(CONVERT(varchar(32), SERVERPROPERTY('ProductVersion')), 4)) AS s"
    );
    surum = r && r[0] ? r[0].s : null;
  } catch {}
  const satirlar = [ilk, "", "Bu bir IZIN hatasi (baglanti kuruldu, yetki yetmedi)."];
  if (msdbHatasiMi(arac, e)) {
    satirlar.push("Gereken: msdb veritabanina erisim ve msdb.dbo.backupset uzerinde SELECT izni.");
  } else if (surum == null) {
    satirlar.push(
      "Gereken: SQL Server 2022 ve sonrasinda VIEW SERVER PERFORMANCE STATE, 2019 ve oncesinde VIEW SERVER STATE (sunucu surumu okunamadi)."
    );
  } else {
    satirlar.push(`Gereken (SQL Server ${surumAdi(surum)}): ${izinAdi(surum)} izni.`);
  }
  satirlar.push("Ayrinti: MUSTERI-KURULUM.md, 'SQL hesabi ve izinler' bolumu.");
  return satirlar.join("\n");
}
