import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

// scripts/imza-dogrula.ps1 mantigi: Get-AuthenticodeSignature sahte bir fonksiyonla degistirilir.
// pwsh yoksa (ornegin yalniz node kurulu makine) testler atlanir.
const kok = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const betik = path.join(kok, "scripts", "imza-dogrula.ps1");
const pwsh = spawnSync("pwsh", ["-NoProfile", "-Command", "1"], { encoding: "utf8" });
const pwshVar = !pwsh.error && pwsh.status === 0;

function calistir(durum, { zaman = true, konu = "CN=DMC Bilgi Teknolojileri", izinli = false, yayimci = "" } = {}) {
  const dizin = mkdtempSync(path.join(tmpdir(), "imza-"));
  const dosya = path.join(dizin, "x.exe");
  writeFileSync(dosya, "x");
  const sahte = `
function Get-AuthenticodeSignature {
  param([string]$LiteralPath)
  $o = [pscustomobject]@{ Status = '${durum}'; SignerCertificate = $null; TimeStamperCertificate = $null }
  if ('${durum}' -ne 'NotSigned') {
    $o.SignerCertificate = [pscustomobject]@{ Subject = '${konu}' }
    if (${zaman ? "$true" : "$false"}) { $o.TimeStamperCertificate = [pscustomobject]@{ Subject = 'CN=Zaman' } }
  }
  $o
}
& '${betik}' -Dosyalar '${dosya}' ${izinli ? "-ImzasizIzinli" : ""} ${yayimci ? `-BeklenenYayimci '${yayimci}'` : ""}
exit $LASTEXITCODE`;
  const r = spawnSync("pwsh", ["-NoProfile", "-Command", sahte], { encoding: "utf8" });
  return { kod: r.status, cikti: r.stdout + r.stderr };
}

const opts = { skip: !pwshVar && "pwsh yok" };

test("imza: gecerli imza ve zaman damgasi gecer", opts, () => {
  assert.equal(calistir("Valid").kod, 0);
});
test("imza: imzasiz dosya hata verir", opts, () => {
  const r = calistir("NotSigned");
  assert.equal(r.kod, 1);
  assert.match(r.cikti, /imzasiz/);
});
test("imza: imzasiz dosya -ImzasizIzinli ile gecer", opts, () => {
  assert.equal(calistir("NotSigned", { izinli: true }).kod, 0);
});
test("imza: -ImzasizIzinli bozuk imzayi gecirmez", opts, () => {
  assert.equal(calistir("HashMismatch", { izinli: true }).kod, 1);
});
test("imza: zaman damgasi yoksa hata verir", opts, () => {
  const r = calistir("Valid", { zaman: false });
  assert.equal(r.kod, 1);
  assert.match(r.cikti, /zaman damgasi yok/);
});
test("imza: beklenen yayimci tutmazsa hata verir", opts, () => {
  assert.equal(calistir("Valid", { yayimci: "DMC" }).kod, 0);
  assert.equal(calistir("Valid", { yayimci: "Baska Firma" }).kod, 1);
});
