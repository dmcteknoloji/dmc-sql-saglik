# Authenticode imza dogrulama (Windows). Kullanim:
#   pwsh scripts/imza-dogrula.ps1 -Dosyalar a.exe,b.exe [-BeklenenYayimci "DMC"] [-ImzasizIzinli]
# Cikis kodu 0: tum dosyalar beklentiyi karsiliyor, 1: karsilamayan dosya var.
# -ImzasizIzinli: imza zorunlu degil (PR ve elle calistirma). Durum yine yazilir,
#   ama NotSigned hata sayilmaz. Imza varsa gecerli olmak zorundadir.
param(
  [Parameter(Mandatory = $true)][string[]]$Dosyalar,
  [string]$BeklenenYayimci = "",
  [switch]$ImzasizIzinli
)

$ErrorActionPreference = "Stop"
$hata = 0

foreach ($d in $Dosyalar) {
  if (-not (Test-Path -LiteralPath $d)) {
    Write-Host "HATA  $d : dosya yok"
    $hata++
    continue
  }
  $s = Get-AuthenticodeSignature -LiteralPath $d
  $durum = [string]$s.Status
  $konu = if ($s.SignerCertificate) { $s.SignerCertificate.Subject } else { "" }
  $zaman = if ($s.TimeStamperCertificate) { $s.TimeStamperCertificate.Subject } else { "" }
  Write-Host ("{0} : durum={1} yayimci='{2}' zaman_damgasi='{3}'" -f $d, $durum, $konu, $zaman)

  if ($durum -eq "NotSigned") {
    if ($ImzasizIzinli) { Write-Host "  imzasiz (izinli)"; continue }
    Write-Host "HATA  $d : imzasiz"
    $hata++
    continue
  }
  if ($durum -ne "Valid") {
    Write-Host "HATA  $d : imza gecerli degil ($durum)"
    $hata++
    continue
  }
  if (-not $s.TimeStamperCertificate) {
    Write-Host "HATA  $d : zaman damgasi yok"
    $hata++
  }
  if ($BeklenenYayimci -and ($konu -notlike "*$BeklenenYayimci*")) {
    Write-Host "HATA  $d : yayimci '$BeklenenYayimci' icermiyor"
    $hata++
  }
}

if ($hata -gt 0) { Write-Host "Imza dogrulama BASARISIZ: $hata hata"; exit 1 }
Write-Host "Imza dogrulama tamam: $($Dosyalar.Count) dosya"
exit 0
