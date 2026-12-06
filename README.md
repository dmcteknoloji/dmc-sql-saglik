# DMC SQL Saglik — Windows Kurulum Uygulamasi (Electron)

Teknik olmayan müşteri için **çift tıkla kurulum**. Tek bir Electron uygulaması iki rol oynar:

1. **Normal açılış → kurulum sihirbazı (GUI):** müşteri SQL bilgisini girer, "Bağlantıyı Test Et", "Kur". Uygulama, AI istemcisinin (ör. Claude Desktop) ayar dosyasına gerekli `mcpServers` bloğunu **otomatik** yazar.
2. **AI istemcisi tarafından `ELECTRON_RUN_AS_NODE=1` ile çağrılınca → saf Node modunda `mcp/index.js`'i (MCP sunucusu) çalıştırır.** Böylece müşteriye ayrıca Node.js kurmak gerekmez; tek `.exe` her şeyi yapar.

> MCP **salt-okunur**: yalnızca DMV/SELECT teşhis araçları (`sunucu_sagligi`, `aktif_sorgular_blocking`, `eksik_indexler`). Hiçbir şey değiştirmez.

## Proje yapısı

```
main.js                 Electron ana süreç (GUI + bağlantı testi + config yazma)
preload.js              güvenli IPC köprüsü
renderer/               sihirbaz arayüzü (HTML/CSS/JS)
mcp/index.js            gömülü MCP sunucusu (salt-okunur)
mcp/package.json        motor bağımlılıkları (extraResources ile paketlenir)
.github/workflows/      Windows installer'ı otomatik üreten CI
```

## Geliştirme (GUI'yi denemek)

```bash
npm ci                    # uygulama bağımlılıkları (package-lock.json'a göre)
npm ci --prefix mcp       # gömülü MCP motorunun bağımlılıkları (mcp/package-lock.json'a göre)
npm test                  # birim testleri + MCP stdio duman testi
npm start                 # sihirbaz penceresi açılır
```

MCP bağımlılıkları artık `postinstall` ile kurulmaz, yukarıdaki ikinci komutla bir kez kurulur.

## Windows installer üretmek

> `.exe` üretimi Windows gerektirir. İki yol:

**A) GitHub Actions (önerilen):** Her pull request'te iş otomatik çalışır (kilitli kurulum, testler, kurucu, paketli EXE ile MCP duman testi). Repoyu push'la; bir `v*` etiketi at (`git tag v1.0.0 && git push --tags`) ya da Actions sekmesinden `build-windows`'u elle çalıştır. `dist/*.exe` artifact olarak iner.

**B) Bir Windows makinesinde:**
```bash
npm ci
npm ci --prefix mcp
npm run dist       # dist/ altında NSIS kurulumu (.exe)
```

Üretilen paketin MCP'yi başlattığını elle denemek için:

```bash
node scripts/mcp-smoke.mjs -- "dist/win-unpacked/DMC SQL Saglik.exe" "dist/win-unpacked/resources/mcp/index.js"
```

## Windows kurucusunu imzalama (Authenticode)

Şu an yayımlanan kurucu imzasızdır (`Get-AuthenticodeSignature` sonucu `NotSigned`), bu yüzden Windows SmartScreen uyarı gösterir. İmzalama altyapısı iş akışında hazırdır, bir kod imzalama sertifikası tanımlanınca devreye girer:

1. Depoda **Settings > Secrets and variables > Actions** altına şunları ekleyin:
   - Secret `WIN_CSC_LINK`: PFX sertifikasının base64 metni ya da erişilebilir https adresi
   - Secret `WIN_CSC_KEY_PASSWORD`: PFX parolası
   - Değişken `IMZA_YAYIMCI_ADI` (isteğe bağlı): sertifika konusunda geçmesi gereken yayımcı adı. Verilirse doğrulama adımı farklı bir yayımcıyı reddeder.
2. `build-windows` işi `electron-builder` ile kurucuyu ve uygulama EXE'sini SHA-256 ile imzalar ve RFC 3161 zaman damgası ekler.
3. `scripts/imza-dogrula.ps1` kurucuyu, `win-unpacked` EXE'sini ve sessiz kurulumdan sonra kurulu EXE'yi `Get-AuthenticodeSignature` ile denetler: durum `Valid`, zaman damgası var, yayımcı adı beklenene uyuyor.
4. `v*` etiketi ile çalışan iş, sertifika secret'ı yoksa başlamadan başarısız olur ve taslak sürüm oluşmaz. Geçici istisna için `IMZASIZ_SURUME_IZIN=true` depo değişkeni tanımlanır, bu durumda paket imzasız kalır ve doğrulama adımı yalnız durumu yazar.
5. Doğrulama geçen etiket işi, kurucuyu taslak (draft) sürüm olarak yükler. Yayımlamayı bir insan yapar.

Pull request ve elle çalıştırmada sertifika yoksa paket imzasız üretilir. Bu çalışmalarda doğrulama adımı durumu yazar ama `NotSigned` hata sayılmaz. İmza varsa geçerli olmak zorundadır.

SmartScreen notu: imza, uyarıdaki yayımcıyı "Bilinmeyen yayımcı" yerine sertifika sahibinin adıyla gösterir. İtibar yeni bir sertifikada zamanla oluşur, imza uyarının ilk günden kalkacağı anlamına gelmez. Azure Trusted Signing gibi bulut imzalama kullanılacaksa `electron-builder` `win.azureSignOptions` ayarı gerekir, mevcut PFX akışının yerine geçer.

Müşteri açısından kurulum: imzalı sürümde indirilen kurucunun dosya özelliklerindeki **Dijital İmzalar** sekmesinde yayımcı adı görünür. Bu adı DMC'nin bildirdiği adla karşılaştırın. İmzasız sürümde SmartScreen'de **Daha fazla bilgi > Yine de çalıştır** gerekir.

## Electron sürümü ve güncelleme

Uygulama Electron 45 hattındadır (Electron ekibi son üç kararlı ana sürümü destekler). Geliştirme için Node.js 22.12 ya da üstü gerekir. `.github/dependabot.yml` Electron, electron-builder, MCP bağımlılıkları ve GitHub Actions için haftalık güncelleme PR'ı açar. Her PR'da `build-windows` işi paketli EXE ile MCP'yi başlatıp sınar.

`electron-builder` 26, `extraResources` içinde kök `node_modules` klasörünü kopyalamaz. Bu yüzden `package.json` içinde `mcp/node_modules` ayrı bir `extraResources` girdisi olarak tanımlıdır. Bu girdi silinirse paketli MCP açılmaz, duman testi bunu yakalar.

## Mevcut Electron ürünüyle birlikte yayınlama

Bu uygulama bağımsız çalışır. Mevcut Electron ürününüze **modül** olarak da gömülebilir:
- `mcp/` klasörünü `extraResources` olarak ekleyin,
- "SQL Sağlık" kurulum penceresini (renderer) bir görünüm olarak açın,
- config yazma mantığını (`main.js` içindeki `install` IPC) ana ürününüze taşıyın.

## DMC veri platformu ailesi

Bu asistan **anlık** teşhis verir. Sürekli izleme, geçmiş trend, uyarı ve yönetişim için DMC'nin ürünü **[SentinelDB360](https://sentineldb360.com)** (veritabanı izleme yazılımı). Sihirbazın kurulum sonrası ekranı ve gömülü `surekli_izleme` aracı kullanıcıyı doğal olarak buraya yönlendirir.

## Notlar
- Sihirbaz şu an **Claude Desktop** ayar dosyasını yazar. ChatGPT/Gemini için ayar yolu/biçimi farklıdır; `main.js > claudeConfigPath()` ve `install` bunun için genişletilebilir.
- İkon eklemek için `build/icon.ico` koyup `package.json > build.win.icon` ayarlayın.

## Lisans

Bu proje MIT lisansıyla dağıtılır, metin kökteki `LICENSE` dosyasındadır (`package.json` ve `mcp/package.json` de `MIT` der).

Kurucu paketine giren üçüncü taraf bağımlılıkların lisans bildirimi `THIRD-PARTY-NOTICES.txt` dosyasındadır. `LICENSE` ve `THIRD-PARTY-NOTICES.txt` kurulum klasöründe EXE'nin yanına kopyalanır (`package.json > build.extraFiles`). Electron ve Chromium bildirimleri electron-builder'ın koyduğu `LICENSE.electron.txt` ve `LICENSES.chromium.html` dosyalarındadır.

Bağımlılık değiştiğinde bildirimi yeniden üretin (önce `npm ci` ve `npm ci --prefix mcp`):

```bash
node scripts/ucuncu-taraf-bildirimleri.mjs            # THIRD-PARTY-NOTICES.txt yazar
node scripts/ucuncu-taraf-bildirimleri.mjs --kontrol  # bildirim eksik mi, izinsiz lisans var mı bakar
```

`node --test` aynı kontrolü yapar (test/lisans-bildirimleri.test.mjs). Yalnız üretim bağımlılıkları kapsanır, Electron ve electron-builder geliştirme bağımlılığıdır.
