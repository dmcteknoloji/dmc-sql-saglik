# SQL Server Sağlık Asistanı: Kurulum Rehberi

Bu asistanla SQL Server'ınıza yapay zekaya soru sorar gibi sorabilirsiniz. Örneğin "Sunucum neden yavaş?" diye yazarsınız, cevap sunucunuzdan canlı çekilir.

Asistan sunucunuzu yalnızca okur. Tablo oluşturmaz, veri yazmaz, ayar değiştirmez. Bunu iki katman sağlar: araçlar yalnızca teşhis (DMV) sorguları çalıştırır ve bağlandığı SQL hesabına yalnızca okuma izinleri verilir (bkz. [SQL hesabı ve izinler](#sql-hesabı-ve-izinler)).

Sorgu sonuçlarının yapay zeka istemcisine gittiğini ve hangi veri türlerini içerebileceğini [aşağıda](#istemciye-hangi-veri-gider) açıkça yazdık. Kurmadan önce okuyun.

## Başlamadan önce

| Gereken | Not |
|---|---|
| Windows bilgisayar | Kurucu yalnızca Windows içindir |
| Claude Desktop | Ücretsiz hesapla çalışır: https://claude.ai/download |
| SQL Server'a erişim | Sunucu adı (gerekirse port) ve salt-okunur SQL hesabı |
| Node.js | Gerekmez. Kurucu kendi çalışma ortamını getirir |

Salt-okunur SQL hesabını sunucu yöneticiniz (DBA) bir kez açar. Hazır betik: [docs/salt-okunur-hesap.sql](docs/salt-okunur-hesap.sql).

## Kurulum: tek akış

1. **SQL hesabını açtırın.** DBA, [docs/salt-okunur-hesap.sql](docs/salt-okunur-hesap.sql) betiğini SSMS'te çalıştırır. Betik `mcp_readonly` adlı hesabı açar ve sunucu sürümüne uygun izni verir. Parola betiğe yazılıp çalıştırıldıktan sonra silinir. DBA parolayı size güvenli bir kanaldan iletir.
2. **Claude Desktop'ı kurun** ve hesabınızla bir kez giriş yapın.
3. **Kurucuyu indirin.** [Son sürüm sayfasından](https://github.com/dmcteknoloji/dmc-sql-saglik/releases/latest) `DMC-SQL-Saglik-Setup-<sürüm>.exe` dosyasını indirin ve çift tıklayın. Kurucu şu an dijital olarak imzalı değilse Windows SmartScreen uyarı gösterebilir (imza çalışması: [#11](https://github.com/dmcteknoloji/dmc-sql-saglik/issues/11)).
4. **Sihirbazı doldurun.** Sunucu adını (örn. `SQLSUNUCU` ya da `10.0.0.5,1433`), kullanıcıyı (`mcp_readonly`) ve parolayı girin. Parola kurucuda sizin tarafınızdan girilir, size hazır bir metin içinde gönderilmez.
5. **Bağlantıyı Test Et**'e basın. Test iki ayrı şeyi bildirir: bağlanabildi mi ve gerekli izinler var mı. "Bağlantı başarılı" yazıp altında izin uyarısı çıkarsa bağlantı çalışıyor ama bazı araçlar sonuç vermeyecek demektir. Eksik izni DBA'ya iletin.
6. **Kur**'a basın. Kurucu Claude Desktop ayar dosyasına (`%APPDATA%\Claude\claude_desktop_config.json`) `mssql-health` kaydını yazar. Geçerli bir ayar dosyasındaki diğer MCP kayıtları ve ayarlar korunur.
7. **Claude Desktop'ı tamamen kapatıp yeniden açın.** Pencereyi kapatmak yetmez, görev çubuğundaki simgeden de çıkın.
8. **İlk soruyu sorun:** "SQL sunucumun sağlığını göster". Claude aracı çalıştırmak için izin isteyebilir, izin verin. Cevap bir sağlık karnesi olarak gelir.

Sihirbazdaki **Hızlı Sağlık Taraması** düğmesi aynı bağlantıyla uygulama içinde bir özet gösterir. Bu tarama sonucu Claude'a göndermez.

> Kuruluma başlamadan `claude_desktop_config.json` dosyasının bir kopyasını alın. Dosya bozuk bir JSON ise kurucunun bu sürümdeki davranışı güvenli değildir (takip: [#2](https://github.com/dmcteknoloji/dmc-sql-saglik/issues/2)).

## Elle yapılandırma (mevcut kayıtları koruyarak)

Sihirbazın otomatik yazmadığı bir istemci kullanıyorsanız ya da ayarı kendiniz eklemek istiyorsanız:

1. Sihirbazı doldurup **Kur**'a basın. Bitiş ekranında **Ayarı panoya kopyala** bağlantısı çıkar. Bu adım Claude Desktop ayar dosyasını da yazar. İstemciniz Claude Desktop değilse o kayıt işinize yaramaz ama zarar da vermez.
2. İstemcinizin MCP ayar dosyasını açın.
3. Panodaki bloktan yalnızca `mssql-health` kaydını alıp dosyadaki `mcpServers` bölümüne ekleyin. Dosyada başka kayıt varsa onlara dokunmayın, hiçbirini silmeyin. `mcpServers` bölümü yoksa bloğun tamamını ekleyebilirsiniz.
4. JSON'un geçerli kaldığını kontrol edin (virgüller, süslü parantezler), kaydedin ve istemciyi yeniden başlatın.
5. Pano içeriğinde parola bulunur. İşiniz bitince panoya başka bir şey kopyalayın ve bloğu bir yere yapıştırıp bırakmayın.

## Hangi istemciler denendi

| İstemci | Durum | Nasıl |
|---|---|---|
| Claude Desktop (Windows) | Otomatik. Kurucu ayar dosyasını yazar | Sihirbaz |
| stdio destekleyen diğer MCP istemcileri | Elle. Ayar bloğu panoya kopyalanır, istemcinin MCP ayarına eklenir | Elle yapılandırma |
| ChatGPT, Gemini ve diğerleri | Doğrulanmamış. Bu istemcilerde denendiğine dair kanıtımız yok, destek vaat edilmez | Yok |

Asistan taşıma olarak yalnızca stdio kullanır: istemci kurulu uygulamayı alt süreç olarak başlatır ve standart giriş/çıkış üzerinden konuşur. Uzak (HTTP) bağlantı desteği yoktur.

## SQL hesabı ve izinler

Betik ([docs/salt-okunur-hesap.sql](docs/salt-okunur-hesap.sql)) sunucu sürümüne göre şunları verir:

| SQL Server sürümü | Sunucu izni | Ölçüm |
|---|---|---|
| 2022 | `VIEW SERVER PERFORMANCE STATE` | Ölçüldü (16.0.4315, Docker) |
| 2017 | `VIEW SERVER STATE` | Ölçüldü (14.0.3560, Docker) |
| 2019, 2016 | `VIEW SERVER STATE` | Ölçülmedi. Microsoft belgesine göre 2019 ve öncesi bu izni ister |
| 2025 | `VIEW SERVER PERFORMANCE STATE` varsayılır | Ölçülmedi |

Yedek bilgisi için de `msdb` içinde bir kullanıcı ve `dbo.backupset` üzerinde `SELECT` verilir. 2022'de `VIEW SERVER STATE` izni `VIEW SERVER PERFORMANCE STATE` iznini de kapsar, yani eski izinle açılmış bir hesap 2022'de de çalışır. Tersi geçerli değildir.

Ölçülen sonuçlar (araçlar gerçek MCP sürecinden stdio ile çağrıldı, 17 araç, `surekli_izleme` hariç):

| Hesap | SQL 2022 | SQL 2017 |
|---|---|---|
| Sunucu izni yok (yalnızca bağlanabilir) | 3 araç çalıştı, 14 araç izin hatasıyla düştü | 3 araç çalıştı, 14 araç izin hatasıyla düştü |
| Yalnızca `VIEW SERVER PERFORMANCE STATE` | 17 araç çalıştı | Bu izin 2017'de yok |
| `VIEW SERVER STATE` | 17 araç çalıştı | 17 araç çalıştı |
| Betikle açılan `mcp_readonly` | 17 araç çalıştı | 17 araç çalıştı |

İzin hiç yokken de çalışan araçlar `yedek_durumu`, `konfig_denetimi` ve `tam_teshis` oldu. `tam_teshis` bu durumda hata dönmedi, yani eksik izinle de bir karne yazdı. Karnenin okunamayan kontrolleri nasıl göstermesi gerektiği ayrı bir iş olarak takip ediliyor ([#1](https://github.com/dmcteknoloji/dmc-sql-saglik/issues/1)). O iş bitene kadar karnedeki "sorun yok" cümlesi, bütün kontrollerin okunabildiği anlamına gelmeyebilir. Önce sihirbazın bağlantı testindeki izin sonucuna bakın.

**Kısmi sonuç davranışı.** Araçlar birbirinden bağımsız çalışır. Bir izin eksikse yalnızca ilgili araç hata döner. Hata metni bunun bir izin hatası olduğunu ve sunucu sürümüne göre hangi iznin gerektiğini söyler. Diğer araçlar etkilenmez.

**msdb ve yedek.** Varsayılan kurulumda `msdb` içindeki `guest` kullanıcısı bağlanabildiği için her login `backupset` tablosunu okuyabilir (2022'de ölçüldü). Sunucunuzda `guest` bağlantısı kapatılmışsa `yedek_durumu` aracı "msdb veritabanına erişemiyor" hatasıyla düşer (2022'de ölçüldü). Betik `mcp_readonly` için ayrıca kullanıcı açtığı için bundan etkilenmezsiniz.

**Tablo adları.** `eksik_indexler` ve `eksik_index_create` tablo adını bulmak için ilgili veritabanında hesabın bir kullanıcısı olmasını ister. Kullanıcı yoksa araç çalışır ama tablo adı boş gelir (2022'de ölçüldü). İzlemek istediğiniz veritabanları için betikteki isteğe bağlı bloğu çalıştırın.

**Veritabanı.** `index_sagligi` aracı yalnızca bağlandığınız veritabanına bakar. Sihirbazdaki "Veritabanı" alanını boş bırakırsanız `master` kullanılır.

## İstemciye hangi veri gider

Bu asistan veriyi yalnızca bilgisayarınızda tutmaz. Araçların döndürdüğü sonuç yapay zeka istemcisine ve oradan o hizmetin sunucularına gider. Aşağıdaki tablo her aracın sonuçta neler döndürdüğünü gösterir.

| Araç | İstemciye giden veri türü |
|---|---|
| `sunucu_sagligi` | Makine adı, instance adı, sürüm, bellek, CPU, veritabanı sayısı |
| `aktif_sorgular_blocking` | Oturum numaraları, bekleme türleri, veritabanı adı ve çalışan SQL metni (sabit değerler ve parametreler dahil) |
| `pahali_sorgular` | Sorgu metni ve çalışma istatistikleri |
| `acik_transactionlar` | Login adları, bilgisayar adları, uygulama adları, veritabanı adı, süre |
| `eksik_indexler`, `eksik_index_create`, `index_sagligi` | Veritabanı, tablo, index ve kolon adları |
| `yedek_durumu`, `log_kullanimi`, `vlf_log_sagligi`, `tempdb_kullanimi` | Veritabanı adları, yedek zamanları, boyutlar |
| `disk_dosya` | Veritabanı adı, dosyaların mantıksal adları, sürücü harfleri ve boyutlar (tam dosya yolu dönmez) |
| `bekleme_istatistikleri`, `bellek_baskisi`, `konfig_denetimi`, `deadlock` | Sayaçlar, ayar değerleri, deadlock zamanları |
| `tam_teshis` | Makine adı, veritabanı adları (örneğin yedeksiz olanlar), sayısal özetler |

Hiçbir araç kullanıcı tablolarının içeriğini okumaz. Ama sorgu metinleri tablodaki değerleri taşıyabilir: bir uygulama sorguya müşteri adı ya da kimlik numarası gömüyorsa o değer sonuçta görünür.

**İstemciye özgü işleme.** Sonuç, istemcinin modeline gönderilir. Verinin ne kadar süre saklandığı, eğitimde kullanılıp kullanılmadığı ve kimlerin görebildiği o hizmetin planına ve sizin ayarlarınıza bağlıdır. Bu depo bunu denetleyemez. Kullandığınız istemcinin veri saklama ve eğitim ayarlarını kurulumdan önce bilgi güvenliği ekibinizle birlikte kontrol edin.

**Sorgu metnini göndermeme seçeneği.** Ortam değişkeni `MSSQL_SORGU_METNI_GIZLE=1` olduğunda `aktif_sorgular_blocking` ve `pahali_sorgular` araçlarının `sorgu` sütunu `[gizlendi]` olarak döner. Değişkeni istemcinin MCP ayarında `mssql-health` kaydının `env` bölümüne ekleyin:

```json
"env": {
  "MSSQL_SORGU_METNI_GIZLE": "1"
}
```

Bu seçeneğin sınırları şunlardır. Yalnızca bu iki aracın `sorgu` sütununu maskeler, login, bilgisayar ve uygulama adları ile veritabanı ve tablo adları yine gider. Varsayılan olarak kapalıdır. Sihirbazda bir düğmesi yoktur, elle eklenir. Kurucuyu yeniden çalıştırıp **Kur**'a basarsanız `mssql-health` kaydı yeniden yazılır ve bu değişken kaybolabilir, bu durumda yeniden ekleyin.

## Sorun giderme

| Belirti | Olası neden |
|---|---|
| Sihirbazda "Bağlanılamadı" | Sunucu adı, port, güvenlik duvarı ya da SQL kimlik doğrulamasının kapalı olması |
| "Bağlantı başarılı" ve altında izin uyarısı | Hesapta eksik izin var. DBA ile betiği ([docs/salt-okunur-hesap.sql](docs/salt-okunur-hesap.sql)) gözden geçirin |
| Claude'da araç "IZIN hatasi" ile düşüyor | Hata metni gereken izni yazar: sunucu sürümüne göre `VIEW SERVER STATE` ya da `VIEW SERVER PERFORMANCE STATE` |
| Claude'da `mssql-health` hiç görünmüyor | Claude Desktop tamamen kapatılıp açılmamış olabilir. Ayar dosyasındaki JSON'un geçerli olduğunu kontrol edin |

## Takıldınız mı

DMC yanınızda: https://caglarozenc.com
