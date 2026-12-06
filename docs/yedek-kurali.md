# Yedek değerlendirme kuralı

Hızlı Tarama, `yedek_durumu` aracı ve `tam_teshis` karnesi aynı sorguyu ve aynı kuralı kullanır
(`mcp/lib/yedek.cjs`).

## Kapsam

Kullanıcı veritabanları (`database_id > 4`), durumu ONLINE olanlar, snapshot olmayanlar.
OFFLINE, RESTORING ve RECOVERING durumundaki veritabanları yedek hükmüne girmez.

## Eşleşme

`msdb.dbo.backupset` kaydı veritabanı adı ve `family_guid` ile eşleşir.

- Veritabanı silinip aynı adla yeniden oluşturulursa `family_guid` değişir, eski geçmiş yeni veritabanına sayılmaz.
- Restore ve AG replikaları arasında `family_guid` korunur.
- `family_guid` okunamazsa (izin) yalnız ada göre eşleşir. `yedek_durumu` çıktısında `eslesme` sütunu `ad` olur.
- Veritabanı yeniden adlandırıldıysa eski adla alınmış yedekler eşleşmez. Bu durumda "yerel geçmişte kayıt yok" sonucu çıkar, "yedek yok" demek için tek başına yeterli sayılmaz.

## Eşikler

| Durum | Sonuç |
|---|---|
| Son full yedek 24 saatten eski | Uyarı |
| Yerel msdb geçmişinde full kaydı yok, geçmiş 7 günden uzun | Kritik |
| Full kaydı yok, yalnız diff veya log kaydı var | Kritik |
| Full kaydı yok, msdb geçmişi 7 günden kısa | Uyarı, "doğrulanamadı" |
| msdb yedek geçmişi tamamen boş | Uyarı, hüküm verilmez |
| AG üyesi, bu replika yedek için tercih edilen replika değil, kayıt yok ya da eski | Uyarı, yedek başka replikada alınıyor olabilir |

Log yedeği değerlendirilmez. `son_log` yalnızca bilgi olarak listelenir.
24 saat eşiği haftalık full ve günlük diff düzenlerinde gereksiz uyarı üretebilir.

## Yerel geçmiş ile yedek durumu farkı

Yerel msdb geçmişinde kayıt olmaması, yedeğin olmadığı anlamına gelmez. Geçmiş temizlenmiş
olabilir, yedekler başka bir replikada ya da başka bir araçla alınmış olabilir.
Bu yüzden sonuç "full yedek kaydı yok (son N günlük yerel msdb geçmişi)" biçiminde yazılır.
