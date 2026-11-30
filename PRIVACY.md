# Privacy Policy / Gizlilik Politikası

**Last updated / Son güncelleme:** 2026-11-30

## English

Auto Refresh Plus for Firefox does not collect, transmit, sell, or share any data.

- The extension makes **no network requests** and contains no analytics, telemetry, ads, or remote code.
- The extension stores your last used refresh configuration (`mode`, `interval`, `min`, `max`, `bypassCache`) and the auto-start rules you create (page address pattern, interval, enabled state). This data stays in Firefox local extension storage on your device.
- Active session state (schedule, next refresh time, reload count, rule suppression and reload errors) is kept in Firefox's extension session storage, which is in memory and is cleared when Firefox restarts or the tab closes.
- The `tabs` permission is used to read the current tab's title and URL (for the popup header and rule matching) and to reload tabs. Browsing history is never stored or transmitted; only the address patterns you explicitly save as rules are stored locally.
- The `menus` permission is used only to build the right-click menu on the extension's toolbar icon.
- The `alarms` permission is used to wake the Manifest V3 event page when a refresh or countdown update is due. It does not access browsing data.
- No page content is read and no content scripts are injected.

The add-on manifest declares `data_collection_permissions.required = ["none"]`.

Questions: open an issue at <https://github.com/cengizkemec/auto-refresh-plus-firefox/issues>.

## Türkçe

Auto Refresh Plus for Firefox hiçbir veriyi toplamaz, iletmez, satmaz veya paylaşmaz.

- Eklenti **hiçbir ağ isteği** göndermez; analitik, telemetri, reklam veya uzaktan kod içermez.
- Eklenti, en son kullanılan yenileme ayarını (`mode`, `interval`, `min`, `max`, `bypassCache`) ve oluşturduğunuz otomatik başlatma kurallarını (sayfa adresi deseni, aralık, etkinlik durumu) saklar. Bu veriler cihazınızdaki Firefox yerel eklenti depolamasında kalır.
- Etkin oturum durumu (plan, sonraki yenileme zamanı, yenileme sayısı, kural bastırma ve yenileme hataları) Firefox'un eklenti oturum depolamasında tutulur; bu depo bellekte çalışır ve Firefox yeniden başlayınca veya sekme kapanınca temizlenir.
- `tabs` izni, açık sekmenin başlığını ve URL'sini (popup başlığı ve kural eşleştirme için) okumak ve sekmeleri yenilemek için kullanılır. Tarama geçmişi asla saklanmaz veya iletilmez; yalnızca kural olarak açıkça kaydettiğiniz adres desenleri yerel olarak saklanır.
- `menus` izni yalnızca eklentinin araç çubuğu simgesine sağ tık menüsü eklemek için kullanılır.
- `alarms` izni, yenileme veya geri sayım zamanı geldiğinde Manifest V3 olay sayfasını uyandırmak için kullanılır. Tarama verilerine erişmez.
- Hiçbir sayfa içeriği okunmaz ve hiçbir content script enjekte edilmez.

Eklenti manifesti `data_collection_permissions.required = ["none"]` bildirir.

Sorularınız için: <https://github.com/cengizkemec/auto-refresh-plus-firefox/issues>.
